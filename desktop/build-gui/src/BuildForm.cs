using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MerlinRouterSandbox.Desktop
{
    // Three real actions, each one running the repository entrypoint and
    // streaming its actual output into the window:
    //   Build          -> build.bat
    //   Build and run  -> build.bat -Run
    //   Build installer-> build-installer.bat
    public sealed class BuildForm : Form
    {
        private static readonly Color Canvas = Color.FromArgb(15, 17, 23);
        private static readonly Color Surface = Color.FromArgb(22, 26, 34);
        private static readonly Color Ink = Color.FromArgb(215, 224, 234);
        private static readonly Color Dim = Color.FromArgb(136, 153, 170);
        private static readonly Color Accent = Color.FromArgb(88, 166, 255);
        private static readonly Color Good = Color.FromArgb(88, 214, 141);
        private static readonly Color Bad = Color.FromArgb(255, 107, 107);
        private static readonly Color Command = Color.FromArgb(240, 198, 116);

        private readonly string repoRoot;
        private readonly LogSink log;
        private readonly RichTextBox output;
        private readonly Button buildButton;
        private readonly Button runButton;
        private readonly Button installerButton;
        private readonly Label statusLabel;
        private readonly Label exitLabel;
        private readonly Label elapsedLabel;
        private readonly Label rootLabel;
        private readonly System.Windows.Forms.Timer ticker;
        private readonly Stopwatch clock = new Stopwatch();

        private bool busy;
        private volatile bool stopRequested;
        private int activePid;

        public BuildForm()
        {
            repoRoot = Repo.Find(AppDomain.CurrentDomain.BaseDirectory);

            Text = "Merlin Router Sandbox: Build";
            BackColor = Canvas;
            ForeColor = Ink;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(860, 540);
            ClientSize = new Size(1020, 680);
            Font = new Font("Segoe UI", 9f);
            KeyPreview = true;

            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 1;
            root.RowCount = 4;
            root.BackColor = Canvas;
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 92f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 56f));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 34f));

            Panel header = new Panel();
            header.Dock = DockStyle.Fill;
            header.BackColor = Surface;
            header.Padding = new Padding(18, 10, 18, 6);

            TableLayoutPanel headerGrid = new TableLayoutPanel();
            headerGrid.Dock = DockStyle.Fill;
            headerGrid.BackColor = Surface;
            headerGrid.ColumnCount = 2;
            headerGrid.RowCount = 2;
            headerGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            headerGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 430f));
            headerGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 40f));
            headerGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label title = new Label();
            title.Text = "Merlin Router Sandbox";
            title.Font = new Font("Segoe UI Semibold", 17f);
            title.ForeColor = Ink;
            title.Dock = DockStyle.Fill;
            title.TextAlign = ContentAlignment.MiddleLeft;
            headerGrid.Controls.Add(title, 0, 0);

            Label subtitle = new Label();
            subtitle.Text = "Build companion. Every action runs the real entrypoint and shows its real output.";
            subtitle.ForeColor = Dim;
            subtitle.Dock = DockStyle.Fill;
            subtitle.TextAlign = ContentAlignment.TopLeft;
            headerGrid.Controls.Add(subtitle, 0, 1);

            rootLabel = new Label();
            rootLabel.Text = repoRoot == null ? "Repository root not found" : repoRoot;
            rootLabel.ForeColor = Dim;
            rootLabel.AutoEllipsis = true;
            rootLabel.Dock = DockStyle.Fill;
            rootLabel.TextAlign = ContentAlignment.MiddleRight;
            headerGrid.Controls.Add(rootLabel, 1, 0);

            statusLabel = new Label();
            statusLabel.Text = "Ready";
            statusLabel.ForeColor = Accent;
            statusLabel.Dock = DockStyle.Fill;
            statusLabel.TextAlign = ContentAlignment.TopRight;
            headerGrid.Controls.Add(statusLabel, 1, 1);

            header.Controls.Add(headerGrid);
            root.Controls.Add(header, 0, 0);

            FlowLayoutPanel actions = new FlowLayoutPanel();
            actions.Dock = DockStyle.Fill;
            actions.BackColor = Canvas;
            actions.Padding = new Padding(14, 10, 14, 8);
            actions.WrapContents = false;

            buildButton = MakeButton("Build", Color.FromArgb(31, 111, 235));
            buildButton.Click += delegate { StartAction("Build", "build.bat", string.Empty); };
            actions.Controls.Add(buildButton);

            runButton = MakeButton("Build and run", Color.FromArgb(38, 122, 84));
            runButton.Click += delegate { StartAction("Build and run", "build.bat", "-Run"); };
            actions.Controls.Add(runButton);

            installerButton = MakeButton("Build installer", Color.FromArgb(110, 76, 196));
            installerButton.Click += delegate { StartAction("Build installer", "build-installer.bat", string.Empty); };
            actions.Controls.Add(installerButton);

            root.Controls.Add(actions, 0, 1);

            Panel logShell = new Panel();
            logShell.Dock = DockStyle.Fill;
            logShell.BackColor = Color.FromArgb(11, 13, 18);
            logShell.Padding = new Padding(10, 4, 10, 4);

            output = new RichTextBox();
            output.Dock = DockStyle.Fill;
            output.ReadOnly = true;
            output.BackColor = Color.FromArgb(11, 13, 18);
            output.ForeColor = Ink;
            output.BorderStyle = BorderStyle.None;
            output.Font = new Font("Consolas", 9.5f);
            output.WordWrap = false;
            output.ScrollBars = RichTextBoxScrollBars.Both;
            output.DetectUrls = false;
            logShell.Controls.Add(output);
            root.Controls.Add(logShell, 0, 2);

            Panel footer = new Panel();
            footer.Dock = DockStyle.Fill;
            footer.BackColor = Surface;
            footer.Padding = new Padding(16, 4, 16, 4);

            TableLayoutPanel footerGrid = new TableLayoutPanel();
            footerGrid.Dock = DockStyle.Fill;
            footerGrid.BackColor = Surface;
            footerGrid.ColumnCount = 2;
            footerGrid.RowCount = 1;
            footerGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            footerGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 240f));

            exitLabel = new Label();
            exitLabel.Text = "Exit code: none yet";
            exitLabel.ForeColor = Dim;
            exitLabel.Dock = DockStyle.Fill;
            exitLabel.TextAlign = ContentAlignment.MiddleLeft;
            footerGrid.Controls.Add(exitLabel, 0, 0);

            elapsedLabel = new Label();
            elapsedLabel.Text = "Elapsed: 0.0s";
            elapsedLabel.ForeColor = Dim;
            elapsedLabel.Dock = DockStyle.Fill;
            elapsedLabel.TextAlign = ContentAlignment.MiddleRight;
            footerGrid.Controls.Add(elapsedLabel, 1, 0);

            footer.Controls.Add(footerGrid);
            root.Controls.Add(footer, 0, 3);
            Controls.Add(root);

            log = new LogSink(output);

            ticker = new System.Windows.Forms.Timer();
            ticker.Interval = 200;
            ticker.Tick += delegate
            {
                if (!busy) return;
                statusLabel.Text = "Running: " + currentLabel + " (" + Pretty.Duration(clock.Elapsed) + ")";
                elapsedLabel.Text = "Elapsed: " + Pretty.Duration(clock.Elapsed);
            };
            ticker.Start();

            if (repoRoot == null)
            {
                log.Write("Repository root not found.", Bad, true);
                log.Write("Expected a folder that contains build.bat and package.json.", Bad, false);
                log.Write("Move this program back inside the repository, or rebuild it with build.bat.", Dim, false);
                SetButtonsEnabled(false);
            }
            else
            {
                log.Write("Ready. Each action runs from " + repoRoot, Dim, false);
                log.Write("Build runs tests and both companions. Build and run then starts the server.", Dim, false);
            }

            FormClosing += OnClosing;
            Shown += delegate { output.Focus(); };
        }

        private string currentLabel = string.Empty;
        private int lastExitCode;

        public bool IsBusy { get { return busy; } }
        public string LogText { get { return output.Text; } }
        public string ExitText { get { return exitLabel.Text; } }
        public int LastExitCode { get { return lastExitCode; } }

        // Used by the --action harness to run one real action without a click.
        public void RunActionForTest(string scriptName, string arguments)
        {
            StartAction("Build", scriptName, arguments);
        }

        private Button MakeButton(string text, Color back)
        {
            Button button = new Button();
            button.Text = text;
            button.Width = 168;
            button.Height = 34;
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderSize = 0;
            button.BackColor = back;
            button.ForeColor = Color.White;
            button.Font = new Font("Segoe UI Semibold", 9.5f);
            button.Margin = new Padding(0, 0, 10, 0);
            button.Cursor = Cursors.Hand;
            return button;
        }

        private void StartAction(string label, string scriptName, string arguments)
        {
            if (busy)
            {
                log.Write("An action is already running. Wait for it to finish.", Bad, false);
                return;
            }
            if (repoRoot == null)
            {
                log.Write("Cannot run anything: the repository root was not found.", Bad, true);
                statusLabel.Text = "Repository root not found";
                return;
            }

            string script = Path.Combine(repoRoot, scriptName);
            if (!File.Exists(script))
            {
                log.Write("Missing entrypoint: " + script, Bad, true);
                return;
            }

            busy = true;
            stopRequested = false;
            currentLabel = label;
            SetButtonsEnabled(false);
            clock.Reset();
            clock.Start();

            string commandLine = "\"" + script + "\"";
            if (!string.IsNullOrEmpty(arguments)) commandLine += " " + arguments;

            log.Write(string.Empty, Ink, false);
            log.Write("=== " + label + " started " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " ===", Accent, true);
            log.Write("> " + commandLine, Command, false);

            statusLabel.Text = "Running: " + label;
            exitLabel.Text = "Exit code: running";
            exitLabel.ForeColor = Command;

            Thread worker = new Thread(delegate()
            {
                ProcessOutcome outcome = Run.Shell(
                    commandLine,
                    repoRoot,
                    delegate(string line) { log.Write("  " + line, Ink, false); },
                    delegate(string line) { log.Write("  " + line, Bad, false); },
                    delegate { return stopRequested; },
                    delegate(int pid) { activePid = pid; });

                BeginInvoke(new Action(delegate { Finish(label, outcome); }));
            });
            worker.IsBackground = true;
            worker.Name = "build-runner";
            worker.Start();
        }

        private void Finish(string label, ProcessOutcome outcome)
        {
            clock.Stop();
            busy = false;
            activePid = 0;
            SetButtonsEnabled(true);
            ticker.Stop();

            string elapsed = Pretty.Duration(outcome.Elapsed);
            elapsedLabel.Text = "Elapsed: " + elapsed;
            lastExitCode = outcome.ExitCode;

            if (outcome.Canceled)
            {
                statusLabel.Text = "Stopped";
                statusLabel.ForeColor = Command;
                exitLabel.Text = "Exit code: stopped";
                exitLabel.ForeColor = Command;
                log.Write("=== " + label + " stopped after " + elapsed + " ===", Command, true);
            }
            else if (outcome.ExitCode == 0)
            {
                statusLabel.Text = "Finished";
                statusLabel.ForeColor = Good;
                exitLabel.Text = "Exit code: 0";
                exitLabel.ForeColor = Good;
                log.Write("=== " + label + " finished: exit 0 in " + elapsed + " ===", Good, true);
            }
            else
            {
                statusLabel.Text = "Failed";
                statusLabel.ForeColor = Bad;
                exitLabel.Text = "Exit code: " + outcome.ExitCode.ToString();
                exitLabel.ForeColor = Bad;
                log.Write("=== " + label + " failed: exit " + outcome.ExitCode.ToString() + " in " + elapsed + " ===", Bad, true);
                if (!string.IsNullOrEmpty(outcome.Failure))
                {
                    log.Write("    " + outcome.Failure, Bad, false);
                }
            }
        }

        private void SetButtonsEnabled(bool enabled)
        {
            buildButton.Enabled = enabled;
            runButton.Enabled = enabled;
            installerButton.Enabled = enabled;
        }

        private void OnClosing(object sender, FormClosingEventArgs e)
        {
            if (!busy) return;
            DialogResult answer = MessageBox.Show(
                this,
                "An action is still running. Stop it and close the window?",
                "Action still running",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2);
            if (answer != DialogResult.Yes)
            {
                e.Cancel = true;
                return;
            }

            stopRequested = true;
            log.Write("Stopping the running action on request.", Command, false);

            Stopwatch wait = Stopwatch.StartNew();
            while (busy && wait.ElapsedMilliseconds < 6000)
            {
                Application.DoEvents();
                Thread.Sleep(100);
            }
        }

        public string ProbeReport()
        {
            StringBuilder report = new StringBuilder();
            report.AppendLine("repo-root=" + (repoRoot == null ? "missing" : "found"));
            report.AppendLine("repo=" + (repoRoot ?? string.Empty));
            report.AppendLine("build-bat=" + (repoRoot == null ? string.Empty : Path.Combine(repoRoot, "build.bat")));
            report.AppendLine("installer-bat=" + (repoRoot == null ? string.Empty : Path.Combine(repoRoot, "build-installer.bat")));
            report.AppendLine("window=" + Width.ToString() + "x" + Height.ToString());
            report.AppendLine("buttons=3");
            Button[] buttons = new Button[] { buildButton, runButton, installerButton };
            for (int i = 0; i < buttons.Length; i++)
            {
                report.AppendLine("button=" + buttons[i].Text + "|enabled=" + buttons[i].Enabled.ToString() +
                                  "|bounds=" + buttons[i].Bounds.ToString());
            }
            report.AppendLine("log-visible=" + output.Visible.ToString() + "|log-bounds=" + output.Bounds.ToString());
            report.AppendLine("status=" + statusLabel.Text);
            return report.ToString();
        }
    }
}

