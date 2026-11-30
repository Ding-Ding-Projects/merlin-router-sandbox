// Hypervisor discovery and VirtualBox / VMware commands.

using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;

namespace MerlinRouterSandbox.Desktop
{
    public static class Hypervisors
    {
        public static string VirtualBoxManage()
        {
            string onPath = Run.FindOnPath("VBoxManage.exe");
            if (onPath != null) return onPath;
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return Run.FirstExisting(Path.Combine(programFiles, "Oracle", "VirtualBox", "VBoxManage.exe"));
        }

        public static string Vmrun()
        {
            string onPath = Run.FindOnPath("vmrun.exe");
            if (onPath != null) return onPath;
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            return Run.FirstExisting(
                Path.Combine(programFiles, "VMware", "VMware Workstation", "vmrun.exe"),
                Path.Combine(programFilesX86, "VMware", "VMware Workstation", "vmrun.exe"),
                Path.Combine(programFiles, "VMware", "VMware Player", "vmrun.exe"),
                Path.Combine(programFilesX86, "VMware", "VMware Player", "vmrun.exe"));
        }

        public static string OvfTool()
        {
            string onPath = Run.FindOnPath("ovftool.exe");
            if (onPath != null) return onPath;
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            return Run.FirstExisting(
                Path.Combine(programFiles, "VMware", "VMware Workstation", "OVFTool", "ovftool.exe"),
                Path.Combine(programFilesX86, "VMware", "VMware Workstation", "OVFTool", "ovftool.exe"),
                Path.Combine(programFiles, "VMware", "VMware Player", "OVFTool", "ovftool.exe"),
                Path.Combine(programFilesX86, "VMware", "VMware Player", "OVFTool", "ovftool.exe"));
        }

        public static string VboxVersion(string vboxManage)
        {
            if (vboxManage == null) return null;
            System.Text.StringBuilder text = new System.Text.StringBuilder();
            ProcessOutcome outcome = Run.Execute(vboxManage, "--version", null,
                delegate(string line) { text.AppendLine(line); },
                delegate(string line) { text.AppendLine(line); }, null, null);
            return outcome.ExitCode == 0 ? text.ToString().Trim() : null;
        }

        public static List<string> VboxListVms(string vboxManage)
        {
            List<string> names = new List<string>();
            if (vboxManage == null) return names;
            System.Text.StringBuilder text = new System.Text.StringBuilder();
            ProcessOutcome outcome = Run.Execute(vboxManage, "list vms", null,
                delegate(string line) { text.AppendLine(line); }, null, null, null);
            if (outcome.ExitCode != 0) return names;

            string[] lines = text.ToString().Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < lines.Length; i++)
            {
                Match match = Regex.Match(lines[i], "^\\s*\"([^\"]+)\"");
                if (match.Success) names.Add(match.Groups[1].Value);
            }
            return names;
        }

        public static string NewVboxName(List<string> before, List<string> after)
        {
            for (int i = 0; i < after.Count; i++)
            {
                if (!before.Contains(after[i])) return after[i];
            }
            return null;
        }
    }
}
