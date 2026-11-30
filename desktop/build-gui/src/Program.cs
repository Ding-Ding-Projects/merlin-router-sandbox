using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace MerlinRouterSandbox.Desktop
{
    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            if (SquirrelLifecycle.ShouldExit(args)) return 0;

            if (args.Length >= 2 && args[0] == "--probe")
            {
                return Probe(args);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new BuildForm());
            return 0;
        }

        // Headless proof that the real window builds, lays out and paints.
        // The window is placed off screen and captured with PrintWindow, so the
        // person using this computer never sees it move or take focus.
        private static int Probe(string[] args)
        {
            UiProbe.AttachToParentConsole();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            BuildForm form = new BuildForm();
            form.StartPosition = FormStartPosition.Manual;
            form.Location = new Point(-4000, -4000);
            form.ShowInTaskbar = false;
            form.Show();
            UiProbe.Pump(1100);
            UiProbe.Capture(form, args[1]);

            string report = form.ProbeReport();
            Console.WriteLine(report);
            if (args.Length >= 3) File.WriteAllText(args[2], report);
            form.Close();

            bool ok = report.IndexOf("buttons=3", StringComparison.Ordinal) >= 0 &&
                      report.IndexOf("repo-root=found", StringComparison.Ordinal) >= 0;
            Console.WriteLine("probe=" + (ok ? "ok" : "failed"));
            return ok ? 0 : 1;
        }
    }
}
