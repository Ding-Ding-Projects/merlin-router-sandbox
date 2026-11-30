using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace MerlinRouterSandbox.Desktop
{
    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            if (SquirrelLifecycle.ShouldExit(args)) return 0;

            if (args.Length >= 1 && args[0] == "--flash")
            {
                return DiskFlasher.Worker(args);
            }
            if (args.Length >= 2 && args[0] == "--probe")
            {
                return Probe(args);
            }
            if (args.Length >= 1 && args[0] == "--selftest")
            {
                return SelfTest();
            }
            if (args.Length >= 1 && args[0] == "--host-selftest")
            {
                return HostSelfTest(args);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new DeployForm());
            return 0;
        }

        private static int Probe(string[] args)
        {
            UiProbe.AttachToParentConsole();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            DeployForm form = new DeployForm();
            form.StartPosition = FormStartPosition.Manual;
            form.Location = new Point(-4000, -4000);
            form.ShowInTaskbar = false;
            form.Show();
            UiProbe.Pump(1400);
            UiProbe.Capture(form, args[1]);
            string directory = Path.GetDirectoryName(args[1]);
            string baseName = Path.GetFileNameWithoutExtension(args[1]);
            for (int tab = 1; tab < form.TabCount; tab++)
            {
                form.SelectTab(tab);
                UiProbe.Pump(400);
                UiProbe.Capture(form, Path.Combine(directory, baseName + "-tab" + tab.ToString() + ".png"));
            }
            form.SelectTab(0);

            string report = form.ProbeReport();
            Console.WriteLine(report);
            if (args.Length >= 3) File.WriteAllText(args[2], report);
            form.Close();

            bool ok = report.IndexOf("repo-root=found", StringComparison.Ordinal) >= 0 &&
                      report.IndexOf("tabs=4", StringComparison.Ordinal) >= 0;
            Console.WriteLine("probe=" + (ok ? "ok" : "failed"));
            return ok ? 0 : 1;
        }

        // Exercises the exact Docker and health helpers the Host button uses.
        // Cleans up the containers it started unless --keep is passed.
        private static int HostSelfTest(string[] args)
        {
            UiProbe.AttachToParentConsole();
            bool keep = false;
            for (int i = 0; i < args.Length; i++) { if (args[i] == "--keep") keep = true; }

            string repo = Repo.Find(AppDomain.CurrentDomain.BaseDirectory);
            if (repo == null)
            {
                Console.WriteLine("repo-root=missing");
                return 1;
            }
            string compose = Path.Combine(repo, "compose.yaml");
            Console.WriteLine("repo-root=found");
            Console.WriteLine("repo=" + repo);
            Console.WriteLine("compose=" + File.Exists(compose).ToString());
            if (!File.Exists(compose)) return 1;

            string project = Docker.ComposeProject(repo, compose);
            Console.WriteLine("project=" + project);
            Console.WriteLine("command=docker compose -f compose.yaml up -d");

            ProcessOutcome up = Docker.Compose(repo, string.Empty, "up -d",
                delegate(string line) { Console.WriteLine("  " + line); },
                delegate(string line) { Console.WriteLine("  ! " + line); });
            Console.WriteLine("compose-exit=" + up.ExitCode.ToString());
            if (!string.IsNullOrEmpty(up.Failure)) Console.WriteLine("compose-failure=" + up.Failure);
            if (up.ExitCode != 0)
            {
                Console.WriteLine("result=failed-before-health");
                return 1;
            }

            bool healthy = Docker.WaitForHealthy("http://127.0.0.1:8791/health", 180,
                delegate(string line) { Console.WriteLine(line); }, null);
            Console.WriteLine("health=" + healthy.ToString().ToLowerInvariant());
            Net.Address lan = Net.LanAddress();
            Console.WriteLine("lan=" + (lan == null ? "none" : "http://" + lan.IPv4 + ":8791/"));

            if (!keep)
            {
                Console.WriteLine("Cleaning up with docker compose down.");
                Docker.Compose(repo, string.Empty, "down --remove-orphans",
                    delegate(string line) { Console.WriteLine("  " + line); },
                    delegate(string line) { Console.WriteLine("  ! " + line); });
            }

            Console.WriteLine("result=" + (healthy ? "healthy" : "unhealthy"));
            return healthy ? 0 : 1;
        }

        // Headless environment and persistence check. Reads only, plus a temporary
        // instance file that is deleted again, so the real inventory is untouched.
        private static int SelfTest()
        {
            UiProbe.AttachToParentConsole();
            int failures = 0;
            string repoRoot = Repo.Find(AppDomain.CurrentDomain.BaseDirectory);

            Console.WriteLine("repo-root=" + (repoRoot == null ? "missing" : "found"));
            if (repoRoot == null) failures++;
            else
            {
                Console.WriteLine("repo=" + repoRoot);
                Console.WriteLine("version=" + Repo.ReadVersion(repoRoot));
                Console.WriteLine("compose=" + File.Exists(Path.Combine(repoRoot, "compose.yaml")).ToString());
            }

            string docker = Docker.VersionDetail();
            Console.WriteLine("docker=" + (docker ?? "missing"));

            Console.WriteLine("vbox=" + (Hypervisors.VirtualBoxManage() ?? "missing"));
            Console.WriteLine("vmrun=" + (Hypervisors.Vmrun() ?? "missing"));
            Console.WriteLine("ovftool=" + (Hypervisors.OvfTool() ?? "missing"));
            Console.WriteLine("elevated=" + Elevation.IsElevated().ToString());

            List<DiskInfo> disks = Disks.Removable();
            Console.WriteLine("removable-disks=" + disks.Count.ToString(CultureInfo.InvariantCulture));
            for (int i = 0; i < disks.Count; i++)
            {
                Console.WriteLine("disk=" + disks[i].Index.ToString(CultureInfo.InvariantCulture) + "|" +
                                  disks[i].Model + "|" + Pretty.Size(disks[i].Size) + "|" + disks[i].BusLabel);
            }

            Net.Address lan = Net.LanAddress();
            Console.WriteLine("lan=" + (lan == null ? "none" : lan.IPv4 + " (" + lan.InterfaceName + ")"));

            string temporary = Path.Combine(Path.GetTempPath(), "mrs-selftest-" + Guid.NewGuid().ToString("n") + ".json");
            try
            {
                InstanceStore store = new InstanceStore(temporary);
                if (store.Items.Count != 0) failures++;
                InstanceRecord record = new InstanceRecord();
                record.Id = "selftest:1";
                record.Name = "selftest";
                record.Target = "docker";
                record.Version = "0.0.0";
                record.Port = 8791;
                record.CreatedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);
                store.Save();

                InstanceStore reloaded = new InstanceStore(temporary);
                bool found = reloaded.Find("selftest:1") != null;
                Console.WriteLine("store-roundtrip=" + (found ? "ok" : "failed"));
                if (!found) failures++;
                reloaded.Remove("selftest:1");
                InstanceStore afterRemove = new InstanceStore(temporary);
                Console.WriteLine("store-remove=" + (afterRemove.Items.Count == 0 ? "ok" : "failed"));
                if (afterRemove.Items.Count != 0) failures++;
            }
            catch (Exception ex)
            {
                Console.WriteLine("store-error=" + ex.Message);
                failures++;
            }
            finally
            {
                try { if (File.Exists(temporary)) File.Delete(temporary); } catch { }
            }

            Console.WriteLine("failures=" + failures.ToString(CultureInfo.InvariantCulture));
            return failures == 0 ? 0 : 1;
        }
    }
}
