// Instance inventory for the deployment companion.
// The file lives in %APPDATA%\MerlinRouterSandbox\instances.json and holds only
// instances that this program created. Nothing is discovered or adopted.

using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;

namespace MerlinRouterSandbox.Desktop
{
    [DataContract]
    public sealed class InstanceRecord
    {
        [DataMember(Name = "id")] public string Id { get; set; }
        [DataMember(Name = "name")] public string Name { get; set; }
        [DataMember(Name = "target")] public string Target { get; set; }
        [DataMember(Name = "version")] public string Version { get; set; }
        [DataMember(Name = "url")] public string Url { get; set; }
        [DataMember(Name = "port")] public int Port { get; set; }
        [DataMember(Name = "project")] public string Project { get; set; }
        [DataMember(Name = "vm")] public string Vm { get; set; }
        [DataMember(Name = "vmPath")] public string VmPath { get; set; }
        [DataMember(Name = "createdUtc")] public string CreatedUtc { get; set; }
        [DataMember(Name = "lastHealth")] public string LastHealth { get; set; }
        [DataMember(Name = "lastCheckedUtc")] public string LastCheckedUtc { get; set; }
    }

    [DataContract]
    internal sealed class InstanceFile
    {
        [DataMember(Name = "instances")] public List<InstanceRecord> Items { get; set; }
    }

    public sealed class InstanceStore
    {
        public readonly string FilePath;
        public readonly List<InstanceRecord> Items = new List<InstanceRecord>();

        public InstanceStore() : this(null)
        {
        }

        public InstanceStore(string overridePath)
        {
            if (string.IsNullOrEmpty(overridePath))
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                FilePath = Path.Combine(appData, "MerlinRouterSandbox", "instances.json");
            }
            else
            {
                FilePath = overridePath;
            }
            Load();
        }

        public void Load()
        {
            Items.Clear();
            try
            {
                if (!File.Exists(FilePath)) return;
                using (FileStream stream = File.OpenRead(FilePath))
                {
                    DataContractJsonSerializer serializer = new DataContractJsonSerializer(typeof(InstanceFile));
                    InstanceFile file = serializer.ReadObject(stream) as InstanceFile;
                    if (file != null && file.Items != null) Items.AddRange(file.Items);
                }
            }
            catch
            {
                // A corrupt inventory is reported by the caller and starts empty.
                // The previous file is kept on disk so it can be inspected.
            }
        }

        public void Save()
        {
            string directory = Path.GetDirectoryName(FilePath);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);

            InstanceFile file = new InstanceFile();
            file.Items = new List<InstanceRecord>(Items);

            string temporary = FilePath + ".tmp";
            using (FileStream stream = File.Create(temporary))
            {
                DataContractJsonSerializer serializer = new DataContractJsonSerializer(typeof(InstanceFile));
                serializer.WriteObject(stream, file);
            }

            if (File.Exists(FilePath))
            {
                string backup = FilePath + ".bak";
                if (File.Exists(backup)) File.Delete(backup);
                File.Replace(temporary, FilePath, backup);
            }
            else
            {
                File.Move(temporary, FilePath);
            }
        }

        public InstanceRecord Find(string id)
        {
            for (int i = 0; i < Items.Count; i++)
            {
                if (string.Equals(Items[i].Id, id, StringComparison.OrdinalIgnoreCase)) return Items[i];
            }
            return null;
        }

        public void Upsert(InstanceRecord record)
        {
            for (int i = 0; i < Items.Count; i++)
            {
                if (string.Equals(Items[i].Id, record.Id, StringComparison.OrdinalIgnoreCase))
                {
                    Items[i] = record;
                    Save();
                    return;
                }
            }
            Items.Add(record);
            Save();
        }

        public void Remove(string id)
        {
            for (int i = 0; i < Items.Count; i++)
            {
                if (string.Equals(Items[i].Id, id, StringComparison.OrdinalIgnoreCase))
                {
                    Items.RemoveAt(i);
                    Save();
                    return;
                }
            }
        }
    }

    public static class InstanceOps
    {
        public const int DefaultPort = 8791;

        public static string DescribeRemoval(InstanceRecord record, string repoRoot)
        {
            if (record.Target == "docker")
            {
                return "This removes the Docker containers and network for instance \"" + record.Name +
                       "\" (compose project \"" + record.Project + "\").\n\n" +
                       "Named volumes are kept on disk. The source files in the repository are not touched.";
            }
            if (record.Target == "virtualbox")
            {
                return "This unregisters and deletes the VirtualBox virtual machine \"" + record.Name +
                       "\", including its virtual disks.\n\nThe appliance file in the repository is not touched.";
            }
            if (record.Target == "vmware")
            {
                return "This stops and deletes the VMware virtual machine \"" + record.Name + "\".\n\n" +
                       "Folder deleted: " + (record.VmPath ?? "(unknown)") + "\n\n" +
                       "The appliance file in the repository is not touched.";
            }
            return "This removes the instance record only. The target is unknown, so nothing else is deleted.";
        }

        public static ProcessOutcome Start(InstanceRecord record, string repoRoot,
            Action<string> outLine, Action<string> errLine)
        {
            if (record.Target == "docker")
            {
                return Docker.Compose(repoRoot, record.Project, "up -d", outLine, errLine);
            }
            if (record.Target == "virtualbox")
            {
                string vbox = Hypervisors.VirtualBoxManage();
                if (vbox == null) return Failure("VBoxManage was not found.");
                return Run.Execute(vbox, "startvm \"" + record.Vm + "\" --type headless", repoRoot, outLine, errLine, null, null);
            }
            if (record.Target == "vmware")
            {
                string vmrun = Hypervisors.Vmrun();
                if (vmrun == null) return Failure("vmrun was not found.");
                return Run.Execute(vmrun, "-T ws start \"" + record.VmPath + "\" nogui", repoRoot, outLine, errLine, null, null);
            }
            return Failure("Unknown target: " + record.Target);
        }

        public static ProcessOutcome Stop(InstanceRecord record, string repoRoot,
            Action<string> outLine, Action<string> errLine)
        {
            if (record.Target == "docker")
            {
                return Docker.Compose(repoRoot, record.Project, "stop", outLine, errLine);
            }
            if (record.Target == "virtualbox")
            {
                string vbox = Hypervisors.VirtualBoxManage();
                if (vbox == null) return Failure("VBoxManage was not found.");
                return Run.Execute(vbox, "controlvm \"" + record.Vm + "\" poweroff", repoRoot, outLine, errLine, null, null);
            }
            if (record.Target == "vmware")
            {
                string vmrun = Hypervisors.Vmrun();
                if (vmrun == null) return Failure("vmrun was not found.");
                return Run.Execute(vmrun, "-T ws stop \"" + record.VmPath + "\" hard", repoRoot, outLine, errLine, null, null);
            }
            return Failure("Unknown target: " + record.Target);
        }

        public static ProcessOutcome Remove(InstanceRecord record, string repoRoot,
            Action<string> outLine, Action<string> errLine)
        {
            if (record.Target == "docker")
            {
                return Docker.Compose(repoRoot, record.Project, "down --remove-orphans", outLine, errLine);
            }
            if (record.Target == "virtualbox")
            {
                string vbox = Hypervisors.VirtualBoxManage();
                if (vbox == null) return Failure("VBoxManage was not found.");
                return Run.Execute(vbox, "unregistervm \"" + record.Vm + "\" --delete", repoRoot, outLine, errLine, null, null);
            }
            if (record.Target == "vmware")
            {
                ProcessOutcome outcome = new ProcessOutcome();
                string vmrun = Hypervisors.Vmrun();
                if (vmrun != null)
                {
                    Run.Execute(vmrun, "-T ws stop \"" + record.VmPath + "\" hard", repoRoot, outLine, errLine, null, null);
                }
                try
                {
                    string folder = Path.GetDirectoryName(record.VmPath);
                    if (!string.IsNullOrEmpty(folder) && Directory.Exists(folder))
                    {
                        Directory.Delete(folder, true);
                        outLine("Deleted " + folder);
                    }
                    outcome.ExitCode = 0;
                }
                catch (Exception ex)
                {
                    outcome.ExitCode = -1;
                    outcome.Failure = ex.Message;
                    errLine(ex.Message);
                }
                return outcome;
            }
            return Failure("Unknown target: " + record.Target);
        }

        public static string CheckHealth(InstanceRecord record)
        {
            string url = "http://127.0.0.1:" + record.Port.ToString() + "/health";
            Net.Health health = Net.Probe(url, 1800);
            return health.Ok ? "healthy" : "unreachable";
        }

        private static ProcessOutcome Failure(string message)
        {
            ProcessOutcome outcome = new ProcessOutcome();
            outcome.ExitCode = -1;
            outcome.Failure = message;
            return outcome;
        }
    }
}
