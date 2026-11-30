// Shared helpers for the Merlin Router Sandbox desktop companions.
// Compiled into both applications. Targets .NET Framework 4.x with C# 5,
// so the code avoids newer language features on purpose.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MerlinRouterSandbox.Desktop
{
    public sealed class ProcessOutcome
    {
        public int ExitCode;
        public TimeSpan Elapsed;
        public bool Canceled;
        public string Failure;
    }

    public static class Run
    {
        // Runs a command through cmd.exe so .bat entrypoints resolve normally.
        // commandLine is the exact command line, for example:
        //   "C:\repo\build.bat" -SkipTests
        public static ProcessOutcome Shell(string commandLine, string workingDirectory,
            Action<string> stdOut, Action<string> stdErr, Func<bool> shouldStop, Action<int> onStarted)
        {
            return Execute("cmd.exe", "/d /s /c \"chcp 65001>nul & " + commandLine + "\"", workingDirectory,
                stdOut, stdErr, shouldStop, onStarted);
        }

        public static ProcessOutcome Execute(string fileName, string arguments, string workingDirectory,
            Action<string> stdOut, Action<string> stdErr, Func<bool> shouldStop, Action<int> onStarted)
        {
            ProcessOutcome outcome = new ProcessOutcome();
            Stopwatch clock = Stopwatch.StartNew();

            ProcessStartInfo info = new ProcessStartInfo(fileName, arguments);
            info.WorkingDirectory = string.IsNullOrEmpty(workingDirectory) ? Environment.CurrentDirectory : workingDirectory;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.StandardOutputEncoding = new UTF8Encoding(false, false);
            info.StandardErrorEncoding = new UTF8Encoding(false, false);

            try
            {
                using (Process process = new Process())
                {
                    process.StartInfo = info;
                    process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                    {
                        if (e.Data != null && stdOut != null) stdOut(e.Data);
                    };
                    process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                    {
                        if (e.Data != null && stdErr != null) stdErr(e.Data);
                    };

                    try
                    {
                        process.Start();
                        if (onStarted != null) onStarted(process.Id);
                    }
                    catch (Exception ex)
                    {
                        outcome.ExitCode = -1;
                        outcome.Failure = ex.Message;
                        outcome.Elapsed = clock.Elapsed;
                        return outcome;
                    }

                    process.BeginOutputReadLine();
                    process.BeginErrorReadLine();

                    while (!process.WaitForExit(200))
                    {
                        if (shouldStop != null && shouldStop())
                        {
                            outcome.Canceled = true;
                            KillTree(process.Id);
                            break;
                        }
                    }

                    if (!process.WaitForExit(15000))
                    {
                        KillTree(process.Id);
                        outcome.ExitCode = -1;
                        outcome.Failure = "The process did not exit after it was stopped.";
                        outcome.Elapsed = clock.Elapsed;
                        return outcome;
                    }

                    outcome.ExitCode = process.ExitCode;
                }
            }
            catch (Exception ex)
            {
                outcome.ExitCode = -1;
                outcome.Failure = ex.Message;
            }

            outcome.Elapsed = clock.Elapsed;
            return outcome;
        }

        public static void KillTree(int pid)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo("taskkill.exe", "/T /F /PID " + pid.ToString(CultureInfo.InvariantCulture));
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                using (Process kill = Process.Start(info))
                {
                    if (kill != null) kill.WaitForExit(5000);
                }
            }
            catch
            {
                // Best effort. The caller reports the canceled state.
            }
        }

        public static string FindOnPath(string fileName)
        {
            string pathVariable = Environment.GetEnvironmentVariable("PATH");
            if (string.IsNullOrEmpty(pathVariable)) return null;
            string[] parts = pathVariable.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < parts.Length; i++)
            {
                try
                {
                    string candidate = Path.Combine(parts[i].Trim(), fileName);
                    if (File.Exists(candidate)) return candidate;
                }
                catch
                {
                    // Ignore malformed PATH entries.
                }
            }
            return null;
        }

        public static string FirstExisting(params string[] candidates)
        {
            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i])) return candidates[i];
            }
            return null;
        }

        public static bool Probe(string exePath, string arguments)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(exePath, arguments);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                using (Process process = Process.Start(info))
                {
                    if (process == null) return false;
                    process.WaitForExit(10000);
                    return process.ExitCode == 0;
                }
            }
            catch
            {
                return false;
            }
        }
    }

    public static class Repo
    {
        // Walks up from the application directory looking for the repository root:
        // a folder that holds build.bat and package.json together.
        public static string Find(string startDirectory)
        {
            string current = Path.GetFullPath(startDirectory);
            for (int i = 0; i < 12 && !string.IsNullOrEmpty(current); i++)
            {
                if (File.Exists(Path.Combine(current, "build.bat")) &&
                    File.Exists(Path.Combine(current, "package.json")))
                {
                    return current;
                }
                DirectoryInfo parent = Directory.GetParent(current);
                if (parent == null) break;
                current = parent.FullName;
            }
            return null;
        }

        public static string ReadVersion(string repoRoot)
        {
            try
            {
                string text = File.ReadAllText(Path.Combine(repoRoot, "package.json"));
                System.Text.RegularExpressions.Match match =
                    System.Text.RegularExpressions.Regex.Match(text, "\"version\"\\s*:\\s*\"([^\"]+)\"");
                if (match.Success) return match.Groups[1].Value;
            }
            catch
            {
                // Falls through to the default below.
            }
            return "0.0.0";
        }
    }

    public static class Net
    {
        public sealed class Address
        {
            public string IPv4;
            public string InterfaceName;
        }

        // Picks the address a person on the same network would use. Virtual
        // adapters and loopback are ranked below physical Ethernet and Wi-Fi.
        public static Address LanAddress()
        {
            Address best = null;
            int bestScore = int.MinValue;

            try
            {
                NetworkInterface[] interfaces = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < interfaces.Length; i++)
                {
                    NetworkInterface nic = interfaces[i];
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;

                    string name = nic.Name ?? string.Empty;
                    int score = 0;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Ethernet) score += 100;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) score += 90;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.GigabitEthernet) score += 100;
                    if (name.IndexOf("vEthernet", StringComparison.OrdinalIgnoreCase) >= 0) score -= 60;
                    if (name.IndexOf("VirtualBox", StringComparison.OrdinalIgnoreCase) >= 0) score -= 60;
                    if (name.IndexOf("VMware", StringComparison.OrdinalIgnoreCase) >= 0) score -= 60;
                    if (name.IndexOf("Loopback", StringComparison.OrdinalIgnoreCase) >= 0) score -= 80;
                    if (name.IndexOf("WSL", StringComparison.OrdinalIgnoreCase) >= 0) score -= 60;
                    if (name.IndexOf("Docker", StringComparison.OrdinalIgnoreCase) >= 0) score -= 30;
                    if (name.IndexOf("Tailscale", StringComparison.OrdinalIgnoreCase) >= 0) score -= 20;

                    IPInterfaceProperties properties = nic.GetIPProperties();
                    foreach (UnicastIPAddressInformation unicast in properties.UnicastAddresses)
                    {
                        if (unicast.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string text = unicast.Address.ToString();
                        if (text.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                        if (text.StartsWith("127.", StringComparison.Ordinal)) continue;
                        if (score > bestScore)
                        {
                            bestScore = score;
                            best = new Address();
                            best.IPv4 = text;
                            best.InterfaceName = name;
                        }
                    }
                }
            }
            catch
            {
                // Reported by the caller as an unavailable address.
            }

            return best;
        }

        public sealed class Health
        {
            public bool Ok;
            public int StatusCode;
            public string Body;
            public string Error;
        }

        public static Health Probe(string url, int timeoutMs)
        {
            Health health = new Health();
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = "GET";
                request.Timeout = timeoutMs;
                request.ReadWriteTimeout = timeoutMs;
                request.Proxy = null;
                request.AllowAutoRedirect = false;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                {
                    health.StatusCode = (int)response.StatusCode;
                    health.Ok = health.StatusCode >= 200 && health.StatusCode < 300;
                    using (StreamReader reader = new StreamReader(response.GetResponseStream()))
                    {
                        health.Body = reader.ReadToEnd();
                    }
                }
            }
            catch (WebException ex)
            {
                HttpWebResponse response = ex.Response as HttpWebResponse;
                if (response != null)
                {
                    health.StatusCode = (int)response.StatusCode;
                    health.Error = response.StatusDescription;
                    response.Close();
                }
                else
                {
                    health.Error = ex.Message;
                }
            }
            catch (Exception ex)
            {
                health.Error = ex.Message;
            }
            return health;
        }
    }

    public static class Hashing
    {
        public static string Sha256File(string path)
        {
            using (FileStream stream = File.OpenRead(path))
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(stream);
                return ToHex(hash);
            }
        }

        public static string ToHex(byte[] bytes)
        {
            StringBuilder builder = new StringBuilder(bytes.Length * 2);
            for (int i = 0; i < bytes.Length; i++) builder.Append(bytes[i].ToString("x2", CultureInfo.InvariantCulture));
            return builder.ToString();
        }
    }

    public static class Pretty
    {
        public static string Size(long bytes)
        {
            double value = bytes;
            string[] units = new string[] { "B", "KB", "MB", "GB", "TB" };
            int unit = 0;
            while (value >= 1024 && unit < units.Length - 1)
            {
                value = value / 1024.0;
                unit++;
            }
            if (unit == 0) return ((long)value).ToString(CultureInfo.InvariantCulture) + " " + units[unit];
            return value.ToString("0.0", CultureInfo.InvariantCulture) + " " + units[unit];
        }

        public static string Duration(TimeSpan span)
        {
            if (span.TotalSeconds < 60) return span.TotalSeconds.ToString("0.0", CultureInfo.InvariantCulture) + "s";
            return ((int)span.TotalMinutes).ToString(CultureInfo.InvariantCulture) + "m " +
                   span.Seconds.ToString(CultureInfo.InvariantCulture) + "s";
        }
    }

    public sealed class LogSink
    {
        private sealed class Entry
        {
            public string Text;
            public Color Color;
            public bool Bold;
        }

        private readonly RichTextBox box;
        private readonly Queue<Entry> pending = new Queue<Entry>();
        private readonly object gate = new object();
        private readonly System.Windows.Forms.Timer timer;

        public LogSink(RichTextBox target)
        {
            box = target;
            timer = new System.Windows.Forms.Timer();
            timer.Interval = 120;
            timer.Tick += delegate { Drain(); };
            timer.Start();
        }

        public void Write(string text, Color color, bool bold)
        {
            lock (gate)
            {
                Entry entry = new Entry();
                entry.Text = text ?? string.Empty;
                entry.Color = color;
                entry.Bold = bold;
                pending.Enqueue(entry);
            }
        }

        private void Drain()
        {
            List<Entry> batch = new List<Entry>();
            lock (gate)
            {
                while (pending.Count > 0 && batch.Count < 400) batch.Add(pending.Dequeue());
            }
            if (batch.Count == 0) return;
            if (box.IsDisposed) return;

            box.SuspendLayout();
            try
            {
                for (int i = 0; i < batch.Count; i++)
                {
                    Entry entry = batch[i];
                    box.SelectionStart = box.TextLength;
                    box.SelectionLength = 0;
                    box.SelectionColor = entry.Color;
                    Font current = box.SelectionFont;
                    if (current != null)
                    {
                        box.SelectionFont = new Font(current, entry.Bold ? FontStyle.Bold : FontStyle.Regular);
                    }
                    box.AppendText(entry.Text + Environment.NewLine);
                }
                box.SelectionStart = box.TextLength;
                box.ScrollToCaret();
            }
            finally
            {
                box.ResumeLayout();
            }
        }
    }

    public static class UiProbe
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AttachConsole(uint processId);

        [DllImport("user32.dll")]
        private static extern bool PrintWindow(IntPtr window, IntPtr deviceContext, uint flags);

        public const uint AttachParentProcess = 0xFFFFFFFF;

        public static void AttachToParentConsole()
        {
            AttachConsole(AttachParentProcess);
        }

        public static void Pump(int milliseconds)
        {
            Stopwatch clock = Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds < milliseconds)
            {
                Application.DoEvents();
                Thread.Sleep(40);
            }
        }

        // Captures the real window surface without placing it on screen.
        public static void Capture(Form form, string path)
        {
            using (Bitmap bitmap = new Bitmap(form.Width, form.Height))
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    IntPtr context = graphics.GetHdc();
                    try
                    {
                        PrintWindow(form.Handle, context, 2);
                    }
                    finally
                    {
                        graphics.ReleaseHdc(context);
                    }
                }
                string directory = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
                bitmap.Save(path, ImageFormat.Png);
            }
        }
    }

    public static class SquirrelLifecycle
    {
        // Squirrel.Windows passes lifecycle arguments such as --squirrel-install
        // and --squirrel-firstrun. The companions exit quietly for those, so an
        // install or an update never forces a window open.
        public static bool ShouldExit(string[] args)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] != null && args[i].StartsWith("--squirrel-", StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }
    }

    public static class Elevation
    {        public static bool IsElevated()
        {
            try
            {
                System.Security.Principal.WindowsIdentity identity =
                    System.Security.Principal.WindowsIdentity.GetCurrent();
                System.Security.Principal.WindowsPrincipal principal =
                    new System.Security.Principal.WindowsPrincipal(identity);
                return principal.IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
            }
            catch
            {
                return false;
            }
        }
    }
}

