// Setup companion for the unsigned bundle.
// Installs both desktop companions for the current user, creates Start Menu
// shortcuts, and registers an uninstall entry. No administrator rights and no
// network access are needed. This is not Squirrel.Windows.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MerlinRouterSandbox.Setup
{
    public static class Program
    {
        private const string Product = "Merlin Router Sandbox";
        private static string sandboxRoot;

        [STAThread]
        public static int Main(string[] args)
        {
            bool silent = false;
            bool uninstall = false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--silent") silent = true;
                if (args[i] == "--uninstall") uninstall = true;
                if (args[i] == "--sandbox-root" && i + 1 < args.Length) sandboxRoot = args[i + 1];
            }

            if (silent)
            {
                AttachConsole(0xFFFFFFFF);
                int code = uninstall ? Uninstall(delegate(string line) { Console.WriteLine(line); })
                                     : Install(delegate(string line) { Console.WriteLine(line); });
                return code;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (SetupForm form = new SetupForm(uninstall))
            {
                Application.Run(form);
                return form.ExitCode;
            }
        }

        public static string Version()
        {
            byte[] bytes = Resource("payload.version.txt");
            return Encoding.UTF8.GetString(bytes).Trim();
        }

        public static string AppDirectory()
        {
            string local = sandboxRoot;
            if (string.IsNullOrEmpty(local)) local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(local, "MerlinRouterSandbox", "app-" + Version());
        }

        public static string StartMenuDirectory()
        {
            string programs = sandboxRoot;
            if (string.IsNullOrEmpty(programs))
            {
                programs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "Microsoft", "Windows", "Start Menu", "Programs");
            }
            return Path.Combine(programs, Product);
        }

        private static byte[] Resource(string name)
        {
            Assembly assembly = Assembly.GetExecutingAssembly();
            using (Stream stream = assembly.GetManifestResourceStream(name))
            {
                if (stream == null) throw new InvalidOperationException("The setup file is missing " + name + ".");
                using (MemoryStream memory = new MemoryStream())
                {
                    stream.CopyTo(memory);
                    return memory.ToArray();
                }
            }
        }

        public static int Install(Action<string> log)
        {
            try
            {
                string app = AppDirectory();
                string menu = StartMenuDirectory();
                log("Product: " + Product + " " + Version());
                log("Install folder: " + app);

                log("Creating the install folder.");
                Directory.CreateDirectory(app);

                log("Writing the build companion.");
                File.WriteAllBytes(Path.Combine(app, "MerlinRouterSandboxBuild.exe"), Resource("payload.MerlinRouterSandboxBuild.exe"));

                log("Writing the deploy companion.");
                File.WriteAllBytes(Path.Combine(app, "MerlinRouterSandboxDeploy.exe"), Resource("payload.MerlinRouterSandboxDeploy.exe"));

                log("Writing the readme.");
                File.WriteAllBytes(Path.Combine(app, "README.txt"), Resource("payload.README.txt"));

                log("Creating Start Menu shortcuts.");
                Directory.CreateDirectory(menu);
                CreateShortcut(Path.Combine(menu, "Build companion.lnk"),
                    Path.Combine(app, "MerlinRouterSandboxBuild.exe"), app, "Build the Merlin Router Sandbox.", null);
                CreateShortcut(Path.Combine(menu, "Deploy companion.lnk"),
                    Path.Combine(app, "MerlinRouterSandboxDeploy.exe"), app, "Deploy the Merlin Router Sandbox.", null);
                CreateShortcut(Path.Combine(menu, "Uninstall Merlin Router Sandbox.lnk"),
                    Application.ExecutablePath, app, "Remove the Merlin Router Sandbox companions.", "--uninstall");

                if (string.IsNullOrEmpty(sandboxRoot))
                {
                    log("Registering the uninstall entry.");
                    WriteUninstallEntry(app);
                }
                else
                {
                    log("Sandbox root in use, skipping the registry entry.");
                }

                log("Installed. Open either companion from the Start Menu.");
                return 0;
            }
            catch (Exception ex)
            {
                log("Install failed: " + ex.Message);
                return 1;
            }
        }

        public static int Uninstall(Action<string> log)
        {
            try
            {
                string app = AppDirectory();
                string menu = StartMenuDirectory();
                log("Removing " + Product + " " + Version() + ".");

                if (Directory.Exists(menu))
                {
                    log("Deleting shortcuts: " + menu);
                    Directory.Delete(menu, true);
                }

                if (Directory.Exists(app))
                {
                    log("Deleting " + app);
                    Directory.Delete(app, true);
                }

                string parent = Path.GetDirectoryName(app);
                if (!string.IsNullOrEmpty(parent) && Directory.Exists(parent) && Directory.GetFileSystemEntries(parent).Length == 0)
                {
                    log("Deleting the empty folder " + parent);
                    Directory.Delete(parent);
                }

                if (string.IsNullOrEmpty(sandboxRoot))
                {
                    log("Removing the uninstall entry.");
                    Registry.CurrentUser.DeleteSubKeyTree(
                        @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MerlinRouterSandbox", false);
                }

                log("Uninstalled.");
                return 0;
            }
            catch (Exception ex)
            {
                log("Uninstall did not finish: " + ex.Message);
                return 1;
            }
        }

        private static void WriteUninstallEntry(string app)
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MerlinRouterSandbox"))
            {
                key.SetValue("DisplayName", Product);
                key.SetValue("DisplayVersion", Version());
                key.SetValue("Publisher", "Merlin Router Sandbox contributors");
                key.SetValue("InstallLocation", app);
                key.SetValue("UninstallString", "\"" + Application.ExecutablePath + "\" --uninstall");
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        private static void CreateShortcut(string linkPath, string target, string workingDirectory, string description, string arguments)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) throw new InvalidOperationException("WScript.Shell is not available, so shortcuts cannot be created.");

            object shell = null;
            object shortcut = null;
            try
            {
                shell = Activator.CreateInstance(shellType);
                shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { linkPath });
                Type shortcutType = shortcut.GetType();
                shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { target });
                shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDirectory });
                shortcutType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
                shortcutType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { target + ",0" });
                if (!string.IsNullOrEmpty(arguments))
                {
                    shortcutType.InvokeMember("Arguments", BindingFlags.SetProperty, null, shortcut, new object[] { arguments });
                }
                shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
            }
            finally
            {
                if (shortcut != null && Marshal.IsComObject(shortcut)) Marshal.ReleaseComObject(shortcut);
                if (shell != null && Marshal.IsComObject(shell)) Marshal.ReleaseComObject(shell);
            }
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AttachConsole(uint processId);
    }

    public sealed class SetupForm : Form
    {
        private readonly bool uninstallMode;
        private readonly Label status;
        private readonly ProgressBar progress;
        private readonly TextBox log;
        private readonly Button close;
        private readonly List<string> lines = new List<string>();
        private readonly object gate = new object();
        private readonly System.Windows.Forms.Timer drain;
        private int exitCode;

        public int ExitCode { get { return exitCode; } }

        public SetupForm(bool uninstall)
        {
            uninstallMode = uninstall;
            Text = uninstall ? "Uninstall Merlin Router Sandbox" : "Install Merlin Router Sandbox";
            ClientSize = new Size(620, 420);
            MinimumSize = new Size(520, 340);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(15, 17, 23);
            ForeColor = Color.FromArgb(215, 224, 234);
            Font = new Font("Segoe UI", 9f);

            status = new Label();
            status.Text = uninstallMode ? "Removing the companions." : "Installing the companions.";
            status.Font = new Font("Segoe UI Semibold", 12f);
            status.Dock = DockStyle.Top;
            status.Height = 40;
            status.Padding = new Padding(16, 8, 16, 0);
            Controls.Add(status);

            progress = new ProgressBar();
            progress.Dock = DockStyle.Top;
            progress.Height = 8;
            progress.Style = ProgressBarStyle.Marquee;
            progress.MarqueeAnimationSpeed = 30;
            Controls.Add(progress);

            Panel logShell = new Panel();
            logShell.Dock = DockStyle.Fill;
            logShell.Padding = new Padding(16, 10, 16, 10);
            log = new TextBox();
            log.Dock = DockStyle.Fill;
            log.Multiline = true;
            log.ReadOnly = true;
            log.ScrollBars = ScrollBars.Vertical;
            log.BackColor = Color.FromArgb(11, 13, 18);
            log.ForeColor = Color.FromArgb(215, 224, 234);
            log.BorderStyle = BorderStyle.FixedSingle;
            log.Font = new Font("Consolas", 9f);
            logShell.Controls.Add(log);
            Controls.Add(logShell);

            Panel footer = new Panel();
            footer.Dock = DockStyle.Bottom;
            footer.Height = 48;
            footer.Padding = new Padding(16, 6, 16, 6);
            close = new Button();
            close.Text = "Close";
            close.Width = 110;
            close.Height = 32;
            close.Enabled = false;
            close.FlatStyle = FlatStyle.Flat;
            close.FlatAppearance.BorderSize = 0;
            close.BackColor = Color.FromArgb(31, 111, 235);
            close.ForeColor = Color.White;
            close.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            close.Location = new Point(footer.Width - 126, 6);
            close.Click += delegate { Close(); };
            footer.Controls.Add(close);
            footer.Resize += delegate { close.Location = new Point(footer.Width - close.Width - 16, 6); };
            Controls.Add(footer);

            drain = new System.Windows.Forms.Timer();
            drain.Interval = 100;
            drain.Tick += delegate { Drain(); };
            drain.Start();
            Shown += delegate { Run(); };
        }

        private void Run()
        {
            Thread thread = new Thread(delegate()
            {
                Action<string> sink = delegate(string line)
                {
                    lock (gate) { lines.Add(line); }
                };
                int code = uninstallMode ? MerlinRouterSandbox.Setup.Program.Uninstall(sink)
                                         : MerlinRouterSandbox.Setup.Program.Install(sink);
                exitCode = code;
                BeginInvoke(new Action(delegate
                {
                    drain.Stop();
                    Drain();
                    progress.Style = ProgressBarStyle.Continuous;
                    progress.Value = 100;
                    status.Text = code == 0 ? (uninstallMode ? "Uninstalled." : "Installed.") : "Did not finish.";
                    status.ForeColor = code == 0 ? Color.FromArgb(88, 214, 141) : Color.FromArgb(255, 107, 107);
                    close.Enabled = true;
                    close.Focus();
                }));
            });
            thread.IsBackground = true;
            thread.Start();
        }

        private void Drain()
        {
            List<string> batch = new List<string>();
            lock (gate)
            {
                batch.AddRange(lines);
                lines.Clear();
            }
            for (int i = 0; i < batch.Count; i++)
            {
                log.AppendText(batch[i] + Environment.NewLine);
            }
        }
    }
}
