using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MerlinRouterSandbox.Desktop
{
    public sealed class DeployForm : Form
    {
        private static readonly Color Canvas = Color.FromArgb(15, 17, 23);
        private static readonly Color Surface = Color.FromArgb(22, 26, 34);
        private static readonly Color Ink = Color.FromArgb(215, 224, 234);
        private static readonly Color Dim = Color.FromArgb(136, 153, 170);
        private static readonly Color Accent = Color.FromArgb(88, 166, 255);
        private static readonly Color Good = Color.FromArgb(88, 214, 141);
        private static readonly Color Bad = Color.FromArgb(255, 107, 107);
        private static readonly Color Command = Color.FromArgb(240, 198, 116);

        private static readonly Color AccentBack = Color.FromArgb(31, 111, 235);
        private static readonly Color PurpleBack = Color.FromArgb(110, 76, 196);
        private static readonly Color GreenBack = Color.FromArgb(38, 122, 84);
        private static readonly Color AmberBack = Color.FromArgb(150, 110, 42);
        private static readonly Color NeutralBack = Color.FromArgb(45, 55, 72);
        private static readonly Color RedBack = Color.FromArgb(150, 62, 52);
        private static readonly Color DisabledBack = Color.FromArgb(33, 38, 46);
        private static readonly Color DisabledInk = Color.FromArgb(110, 120, 132);

        private const int Port = InstanceOps.DefaultPort;
        private const string HealthUrl = "http://127.0.0.1:8791/health";

        private readonly string repoRoot;
        private readonly InstanceStore store;
        private readonly LogSink log;
        private readonly RichTextBox output;

        private readonly Label statusLabel;
        private readonly Label repoLabel;

        private readonly TabControl tabs;
        private readonly Button hostButton;
        private readonly LinkLabel hostLink;
        private readonly Label hostEnv;

        private readonly Button vboxButton;
        private readonly Button vmwareButton;
        private readonly LinkLabel applianceLink;
        private readonly Label applianceEnv;
        private readonly Label ovaLabel;
        private readonly Label imageLabel;
        private readonly ToolTip tips;

        private readonly ListView diskList;
        private readonly Button refreshDisksButton;
        private readonly ComboBox imageBox;
        private readonly TextBox diskNumberBox;
        private readonly TextBox confirmBox;
        private readonly Button flashButton;
        private readonly Label flashNote;

        private readonly ListView instanceList;
        private readonly Button startButton;
        private readonly Button stopButton;
        private readonly Button openButton;
        private readonly Button copyButton;
        private readonly Button removeButton;

        private bool busy;
        private string dockerDetail;
        private bool composePresent;
        private string vboxPath;
        private string vboxVersion;
        private string vmrunPath;
        private string ovftoolPath;
        private bool ovaPresent;
        private string hostUrl;
        private string applianceUrl;

        private sealed class ImageChoice
        {
            public string Label;
            public string Path;

            public override string ToString()
            {
                return Label + (File.Exists(Path) ? " (present)" : " (missing)");
            }
        }

        public DeployForm()
        {
            repoRoot = Repo.Find(AppDomain.CurrentDomain.BaseDirectory);
            store = new InstanceStore();

            Text = "Merlin Router Sandbox: Deploy";
            BackColor = Canvas;
            ForeColor = Ink;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(900, 640);
            ClientSize = new Size(1120, 780);
            Font = new Font("Segoe UI", 9f);

            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 1;
            root.RowCount = 4;
            root.BackColor = Canvas;
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 88f));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 216f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 30f));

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
            headerGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 470f));
            headerGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 38f));
            headerGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label title = new Label();
            title.Text = "Merlin Router Sandbox";
            title.Font = new Font("Segoe UI Semibold", 17f);
            title.ForeColor = Ink;
            title.Dock = DockStyle.Fill;
            title.TextAlign = ContentAlignment.MiddleLeft;
            headerGrid.Controls.Add(title, 0, 0);

            Label subtitle = new Label();
            subtitle.Text = "Deployment companion. Host, import, flash and manage only what this tool creates.";
            subtitle.ForeColor = Dim;
            subtitle.Dock = DockStyle.Fill;
            subtitle.TextAlign = ContentAlignment.TopLeft;
            headerGrid.Controls.Add(subtitle, 0, 1);

            repoLabel = new Label();
            repoLabel.Text = repoRoot == null ? "Repository root not found" : repoRoot;
            repoLabel.ForeColor = Dim;
            repoLabel.AutoEllipsis = true;
            repoLabel.Dock = DockStyle.Fill;
            repoLabel.TextAlign = ContentAlignment.MiddleRight;
            headerGrid.Controls.Add(repoLabel, 1, 0);

            statusLabel = new Label();
            statusLabel.Text = "Ready";
            statusLabel.ForeColor = Accent;
            statusLabel.Dock = DockStyle.Fill;
            statusLabel.TextAlign = ContentAlignment.TopRight;
            headerGrid.Controls.Add(statusLabel, 1, 1);

            header.Controls.Add(headerGrid);
            root.Controls.Add(header, 0, 0);

            tabs = new TabControl();
            tabs.Dock = DockStyle.Fill;
            tabs.Font = new Font("Segoe UI", 9.5f);
            tabs.DrawMode = TabDrawMode.OwnerDrawFixed;
            tabs.Padding = new Point(14, 6);
            tabs.DrawItem += DrawTab;
            root.Controls.Add(tabs, 0, 1);

            TabPage hostPage = MakePage("Host on this computer");
            TabPage appliancePage = MakePage("Appliance image");
            TabPage flashPage = MakePage("Flash a disk");
            TabPage instancePage = MakePage("Instances");

            // Host page
            TableLayoutPanel hostGrid = NewGrid(4);
            hostGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 68f));
            hostGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 52f));
            hostGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 34f));
            hostGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label hostIntro = IntroLabel(
                "Runs the repository compose file with Docker, waits for the health endpoint, then shows the " +
                "address other devices on this network can open. The started stack is recorded so the Instances " +
                "tab can start, stop or remove exactly what this tool created.");
            hostGrid.Controls.Add(hostIntro, 0, 0);

            FlowLayoutPanel hostActions = NewActionRow();
            hostButton = MakeButton("Host on this computer", AccentBack, 220);
            hostButton.Click += delegate { HostOnThisComputer(); };
            hostActions.Controls.Add(hostButton);
            hostGrid.Controls.Add(hostActions, 0, 1);

            hostLink = MakeLink();
            hostLink.Click += delegate { OpenLink(hostLink.Text); };
            hostGrid.Controls.Add(hostLink, 0, 2);

            hostEnv = NewEnvLabel();
            hostGrid.Controls.Add(hostEnv, 0, 3);
            hostPage.Controls.Add(hostGrid);

            // Appliance page
            TableLayoutPanel applianceGrid = NewGrid(6);
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 66f));
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 26f));
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 26f));
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 52f));
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 34f));
            applianceGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label applianceIntro = IntroLabel(
                "Imports the appliance image into a hypervisor, starts it, and waits for the health endpoint. " +
                "Import and start commands run exactly as shown in the output below.");
            applianceGrid.Controls.Add(applianceIntro, 0, 0);

            ovaLabel = NewPlainLabel("Appliance file: checking");
            applianceGrid.Controls.Add(ovaLabel, 0, 1);

            imageLabel = NewPlainLabel("Disk images: checking");
            applianceGrid.Controls.Add(imageLabel, 0, 2);

            FlowLayoutPanel applianceActions = NewActionRow();
            vboxButton = MakeButton("Import into VirtualBox", AccentBack, 210);
            vboxButton.Click += delegate { ImportIntoVirtualBox(); };
            applianceActions.Controls.Add(vboxButton);
            vmwareButton = MakeButton("Import into VMware", PurpleBack, 200);
            vmwareButton.Click += delegate { ImportIntoVmware(); };
            applianceActions.Controls.Add(vmwareButton);
            applianceGrid.Controls.Add(applianceActions, 0, 3);

            applianceLink = MakeLink();
            applianceLink.Click += delegate { OpenLink(applianceLink.Text); };
            applianceGrid.Controls.Add(applianceLink, 0, 4);

            applianceEnv = NewEnvLabel();
            applianceGrid.Controls.Add(applianceEnv, 0, 5);
            appliancePage.Controls.Add(applianceGrid);

            // Flash page
            TableLayoutPanel flashGrid = NewGrid(7);
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 40f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 132f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 36f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 34f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 34f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 52f));
            flashGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label flashWarning = NewPlainLabel(
                "Writing an image erases everything on the disk. Only removable disks are listed. The disk is " +
                "never preselected: type its number and the word ERASE. Every written byte is read back and " +
                "compared before this tool reports success.");
            flashWarning.ForeColor = Command;
            flashGrid.Controls.Add(flashWarning, 0, 0);

            diskList = new ListView();
            diskList.Dock = DockStyle.Fill;
            diskList.View = View.Details;
            diskList.FullRowSelect = true;
            diskList.MultiSelect = false;
            diskList.HideSelection = false;
            diskList.BackColor = Color.FromArgb(11, 13, 18);
            diskList.ForeColor = Ink;
            diskList.BorderStyle = BorderStyle.FixedSingle;
            diskList.Columns.Add("Disk", 60);
            diskList.Columns.Add("Model", 320);
            diskList.Columns.Add("Size", 110);
            diskList.Columns.Add("Bus", 90);
            diskList.Columns.Add("Partitions", 90);
            flashGrid.Controls.Add(diskList, 0, 1);

            FlowLayoutPanel imageRow = NewActionRow();
            refreshDisksButton = MakeButton("Refresh disks", NeutralBack, 130);
            refreshDisksButton.Click += delegate { RefreshDisks(); };
            imageRow.Controls.Add(refreshDisksButton);

            Label imageCaption = NewPlainLabel("Image");
            imageCaption.Margin = new Padding(16, 11, 6, 0);
            imageCaption.AutoSize = true;
            imageRow.Controls.Add(imageCaption);

            imageBox = new ComboBox();
            imageBox.DropDownStyle = ComboBoxStyle.DropDownList;
            imageBox.Width = 620;
            imageBox.BackColor = Color.FromArgb(11, 13, 18);
            imageBox.ForeColor = Ink;
            imageBox.FlatStyle = FlatStyle.Flat;
            imageBox.Margin = new Padding(0, 6, 0, 0);
            imageBox.SelectedIndexChanged += delegate { ApplyAvailability(); };
            imageRow.Controls.Add(imageBox);
            flashGrid.Controls.Add(imageRow, 0, 2);

            FlowLayoutPanel numberRow = NewActionRow();
            Label numberCaption = NewPlainLabel("Disk number from the list");
            numberCaption.Margin = new Padding(0, 8, 8, 0);
            numberCaption.AutoSize = true;
            numberRow.Controls.Add(numberCaption);

            diskNumberBox = new TextBox();
            diskNumberBox.Width = 70;
            diskNumberBox.BackColor = Color.FromArgb(11, 13, 18);
            diskNumberBox.ForeColor = Ink;
            diskNumberBox.BorderStyle = BorderStyle.FixedSingle;
            diskNumberBox.Margin = new Padding(0, 5, 0, 0);
            diskNumberBox.TextChanged += delegate { ApplyAvailability(); };
            numberRow.Controls.Add(diskNumberBox);

            Label numberNote = NewPlainLabel("Selecting a row does not choose the disk.");
            numberNote.Margin = new Padding(14, 8, 0, 0);
            numberNote.AutoSize = true;
            numberNote.ForeColor = Dim;
            numberRow.Controls.Add(numberNote);
            flashGrid.Controls.Add(numberRow, 0, 3);

            FlowLayoutPanel confirmRow = NewActionRow();
            Label confirmCaption = NewPlainLabel("Type ERASE to confirm that everything on this disk is erased");
            confirmCaption.Margin = new Padding(0, 8, 8, 0);
            confirmCaption.AutoSize = true;
            confirmRow.Controls.Add(confirmCaption);

            confirmBox = new TextBox();
            confirmBox.Width = 120;
            confirmBox.BackColor = Color.FromArgb(11, 13, 18);
            confirmBox.ForeColor = Ink;
            confirmBox.BorderStyle = BorderStyle.FixedSingle;
            confirmBox.Margin = new Padding(0, 5, 0, 0);
            confirmBox.TextChanged += delegate { ApplyAvailability(); };
            confirmRow.Controls.Add(confirmBox);
            flashGrid.Controls.Add(confirmRow, 0, 4);

            FlowLayoutPanel flashActions = NewActionRow();
            flashButton = MakeButton("Flash and verify", RedBack, 200);
            flashButton.Click += delegate { FlashSelectedDisk(); };
            flashActions.Controls.Add(flashButton);
            flashGrid.Controls.Add(flashActions, 0, 5);

            flashNote = NewPlainLabel("");
            flashNote.ForeColor = Dim;
            flashGrid.Controls.Add(flashNote, 0, 6);
            flashPage.Controls.Add(flashGrid);

            // Instance page
            TableLayoutPanel instanceGrid = NewGrid(3);
            instanceGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            instanceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 52f));
            instanceGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 26f));

            instanceList = new ListView();
            instanceList.Dock = DockStyle.Fill;
            instanceList.View = View.Details;
            instanceList.FullRowSelect = true;
            instanceList.MultiSelect = false;
            instanceList.HideSelection = false;
            instanceList.BackColor = Color.FromArgb(11, 13, 18);
            instanceList.ForeColor = Ink;
            instanceList.BorderStyle = BorderStyle.FixedSingle;
            instanceList.Columns.Add("Name", 190);
            instanceList.Columns.Add("Target", 100);
            instanceList.Columns.Add("Version", 80);
            instanceList.Columns.Add("Health", 100);
            instanceList.Columns.Add("URL", 380);
            instanceList.Columns.Add("Created", 150);
            instanceList.SelectedIndexChanged += delegate { ApplyAvailability(); };
            instanceGrid.Controls.Add(instanceList, 0, 0);

            FlowLayoutPanel instanceActions = NewActionRow();
            startButton = MakeButton("Start", GreenBack, 90);
            startButton.Click += delegate { StartSelectedInstance(); };
            instanceActions.Controls.Add(startButton);

            stopButton = MakeButton("Stop", AmberBack, 90);
            stopButton.Click += delegate { StopSelectedInstance(); };
            instanceActions.Controls.Add(stopButton);

            openButton = MakeButton("Open", NeutralBack, 90);
            openButton.Click += delegate { OpenSelectedInstance(); };
            instanceActions.Controls.Add(openButton);

            copyButton = MakeButton("Copy link", NeutralBack, 100);
            copyButton.Click += delegate { CopySelectedLink(); };
            instanceActions.Controls.Add(copyButton);

            removeButton = MakeButton("Remove", RedBack, 100);
            removeButton.Click += delegate { RemoveSelectedInstance(); };
            instanceActions.Controls.Add(removeButton);

            Button refreshInstances = MakeButton("Refresh", NeutralBack, 90);
            refreshInstances.Click += delegate { RefreshInstances(); };
            instanceActions.Controls.Add(refreshInstances);
            instanceGrid.Controls.Add(instanceActions, 0, 1);

            Label instanceNote = NewPlainLabel(
                "Only instances recorded by this program are listed. Containers and virtual machines it did not " +
                "create are never adopted, started, stopped or removed.");
            instanceNote.ForeColor = Dim;
            instanceGrid.Controls.Add(instanceNote, 0, 2);
            instancePage.Controls.Add(instanceGrid);

            tabs.TabPages.Add(hostPage);
            tabs.TabPages.Add(appliancePage);
            tabs.TabPages.Add(flashPage);
            tabs.TabPages.Add(instancePage);

            Panel logShell = new Panel();
            logShell.Dock = DockStyle.Fill;
            logShell.BackColor = Color.FromArgb(11, 13, 18);
            logShell.Padding = new Padding(10, 6, 10, 6);

            TableLayoutPanel logGrid = new TableLayoutPanel();
            logGrid.Dock = DockStyle.Fill;
            logGrid.ColumnCount = 1;
            logGrid.RowCount = 2;
            logGrid.RowStyles.Add(new RowStyle(SizeType.Absolute, 18f));
            logGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));

            Label logTitle = new Label();
            logTitle.Text = "Output";
            logTitle.ForeColor = Dim;
            logTitle.Dock = DockStyle.Fill;
            logGrid.Controls.Add(logTitle, 0, 0);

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
            logGrid.Controls.Add(output, 0, 1);

            logShell.Controls.Add(logGrid);
            root.Controls.Add(logShell, 0, 2);

            Panel footer = new Panel();
            footer.Dock = DockStyle.Fill;
            footer.BackColor = Surface;
            footer.Padding = new Padding(16, 2, 16, 2);
            Label footerText = new Label();
            footerText.Text = "Repository: " + (repoRoot ?? "not found") + "   Instance inventory: " + store.FilePath;
            footerText.ForeColor = Dim;
            footerText.Dock = DockStyle.Fill;
            footerText.TextAlign = ContentAlignment.MiddleLeft;
            footerText.AutoEllipsis = true;
            footer.Controls.Add(footerText);
            root.Controls.Add(footer, 0, 3);

            Controls.Add(root);

            tips = new ToolTip();
            tips.AutoPopDelay = 20000;
            tips.InitialDelay = 300;
            tips.ReshowDelay = 100;
            log = new LogSink(output);
            log.Write("Ready. Actions run from " + (repoRoot ?? "an unknown repository"), Dim, false);

            ApplyAvailability();
            RefreshDisks();
            LoadImages();
            RefreshInstances();
            DetectEnvironment();
        }

        private void DrawTab(object sender, DrawItemEventArgs e)
        {
            bool selected = e.Index == tabs.SelectedIndex;
            using (SolidBrush back = new SolidBrush(selected ? Surface : Color.FromArgb(19, 22, 29)))
            {
                e.Graphics.FillRectangle(back, e.Bounds);
            }
            TextRenderer.DrawText(e.Graphics, tabs.TabPages[e.Index].Text, tabs.Font, e.Bounds,
                selected ? Ink : Dim,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }

        private static TabPage MakePage(string title)
        {
            TabPage page = new TabPage(title);
            page.BackColor = Canvas;
            page.ForeColor = Ink;
            page.Padding = new Padding(14);
            return page;
        }

        private static TableLayoutPanel NewGrid(int rows)
        {
            TableLayoutPanel grid = new TableLayoutPanel();
            grid.Dock = DockStyle.Fill;
            grid.BackColor = Canvas;
            grid.ColumnCount = 1;
            grid.RowCount = rows;
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            return grid;
        }

        private static FlowLayoutPanel NewActionRow()
        {
            FlowLayoutPanel row = new FlowLayoutPanel();
            row.Dock = DockStyle.Fill;
            row.BackColor = Canvas;
            row.WrapContents = false;
            row.AutoScroll = false;
            return row;
        }

        private static Label IntroLabel(string text)
        {
            Label label = new Label();
            label.Text = text;
            label.ForeColor = Dim;
            label.Dock = DockStyle.Fill;
            label.TextAlign = ContentAlignment.TopLeft;
            return label;
        }

        private static Label NewPlainLabel(string text)
        {
            Label label = new Label();
            label.Text = text;
            label.ForeColor = Ink;
            label.Dock = DockStyle.Fill;
            label.TextAlign = ContentAlignment.TopLeft;
            return label;
        }

        private static Label NewEnvLabel()
        {
            Label label = new Label();
            label.ForeColor = Dim;
            label.Dock = DockStyle.Fill;
            label.TextAlign = ContentAlignment.TopLeft;
            label.Text = "Checking the environment";
            return label;
        }

        private static LinkLabel MakeLink()
        {
            LinkLabel link = new LinkLabel();
            link.Dock = DockStyle.Fill;
            link.TextAlign = ContentAlignment.TopLeft;
            link.LinkColor = Accent;
            link.ActiveLinkColor = Color.White;
            link.VisitedLinkColor = Accent;
            link.Text = string.Empty;
            link.Visible = false;
            return link;
        }

        private static Button MakeButton(string text, Color back, int width)
        {
            Button button = new Button();
            button.Text = text;
            button.Width = width;
            button.Height = 36;
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderSize = 0;
            button.BackColor = back;
            button.ForeColor = Color.White;
            button.Font = new Font("Segoe UI Semibold", 9.5f);
            button.Margin = new Padding(0, 4, 10, 0);
            button.Cursor = Cursors.Hand;
            return button;
        }

        private void OnUi(Action action)
        {
            if (IsDisposed) return;
            if (InvokeRequired) BeginInvoke(action);
            else action();
        }

        private void Head(string line)
        {
            log.Write(line, Accent, true);
        }

        private void Out(string line)
        {
            log.Write("  " + line, Ink, false);
        }

        private void Err(string line)
        {
            log.Write("  " + line, Bad, false);
        }

        private void Warn(string line)
        {
            log.Write(line, Command, false);
        }

        private void Fail(string line)
        {
            log.Write("FAILED: " + line, Bad, true);
            OnUi(delegate
            {
                statusLabel.Text = "Failed";
                statusLabel.ForeColor = Bad;
            });
        }

        private void StartJob(string label, Action work)
        {
            if (busy)
            {
                Warn("An action is already running. Wait for it to finish.");
                return;
            }
            busy = true;
            ApplyAvailability();
            OnUi(delegate
            {
                statusLabel.Text = "Working: " + label;
                statusLabel.ForeColor = Command;
            });
            Head("=== " + label + " started " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " ===");

            Thread thread = new Thread(delegate()
            {
                try
                {
                    work();
                }
                catch (Exception ex)
                {
                    Fail(ex.Message);
                }
                finally
                {
                    OnUi(delegate
                    {
                        busy = false;
                        statusLabel.Text = "Ready";
                        statusLabel.ForeColor = Accent;
                        ApplyAvailability();
                    });
                }
            });
            thread.IsBackground = true;
            thread.Name = "deploy-job";
            thread.Start();
        }

        private void DetectEnvironment()
        {
            Thread thread = new Thread(delegate()
            {
                string detail = Docker.VersionDetail();
                bool compose = repoRoot != null && File.Exists(Path.Combine(repoRoot, "compose.yaml"));
                string vbox = Hypervisors.VirtualBoxManage();
                string vboxVer = Hypervisors.VboxVersion(vbox);
                string vmrun = Hypervisors.Vmrun();
                string ovftool = Hypervisors.OvfTool();
                bool ova = repoRoot != null && File.Exists(ApplianceOva());

                OnUi(delegate
                {
                    dockerDetail = detail;
                    composePresent = compose;
                    vboxPath = vbox;
                    vboxVersion = vboxVer;
                    vmrunPath = vmrun;
                    ovftoolPath = ovftool;
                    ovaPresent = ova;

                    hostEnv.Text =
                        "Docker: " + (detail ?? "not found on PATH") + Environment.NewLine +
                        "Compose file: " + (compose ? Path.Combine(repoRoot, "compose.yaml") : "compose.yaml is not present") + Environment.NewLine +
                        "Health endpoint: " + HealthUrl;

                    ovaLabel.Text = "Appliance file: " + ApplianceOva() + (ova ? " (present)" : " (missing)");

                    applianceEnv.Text =
                        "VirtualBox: " + (vbox == null ? "not found" : (vboxVersion ?? "found") + " at " + vbox) + Environment.NewLine +
                        "VMware vmrun: " + (vmrun ?? "not found") + Environment.NewLine +
                        "VMware OVF Tool: " + (ovftool ?? "not found");

                    if (vbox == null)
                    {
                        Warn("VirtualBox was not found, so the VirtualBox import button stays disabled.");
                    }
                    if (ovftool == null || vmrun == null)
                    {
                        Warn("VMware import needs both ovftool and vmrun, so that button stays disabled.");
                    }
                    ApplyAvailability();
                });
            });
            thread.IsBackground = true;
            thread.Start();
        }

        private string ApplianceOva()
        {
            if (repoRoot == null) return "appliance\\dist\\merlin-router-sandbox.ova";
            return Path.Combine(repoRoot, "appliance", "dist", "merlin-router-sandbox.ova");
        }

        private void LoadImages()
        {
            imageBox.Items.Clear();
            if (repoRoot == null) return;
            string dist = Path.Combine(repoRoot, "appliance", "dist");
            ImageChoice x64 = new ImageChoice();
            x64.Label = "x86_64";
            x64.Path = Path.Combine(dist, "merlin-router-sandbox-x86_64.img");
            imageBox.Items.Add(x64);

            ImageChoice arm = new ImageChoice();
            arm.Label = "arm64";
            arm.Path = Path.Combine(dist, "merlin-router-sandbox-arm64.img");
            imageBox.Items.Add(arm);

            imageLabel.Text = "Disk images: x86_64 " + (File.Exists(x64.Path) ? "present" : "missing") +
                              ", arm64 " + (File.Exists(arm.Path) ? "present" : "missing");

            for (int i = 0; i < imageBox.Items.Count; i++)
            {
                ImageChoice choice = (ImageChoice)imageBox.Items[i];
                if (File.Exists(choice.Path))
                {
                    imageBox.SelectedIndex = i;
                    break;
                }
            }
            if (imageBox.SelectedIndex < 0 && imageBox.Items.Count > 0) imageBox.SelectedIndex = 0;
        }

        private void RefreshDisks()
        {
            try
            {
                diskList.Items.Clear();
                List<DiskInfo> disks = Disks.Removable();
                for (int i = 0; i < disks.Count; i++)
                {
                    DiskInfo disk = disks[i];
                    ListViewItem item = new ListViewItem(disk.Index.ToString(CultureInfo.InvariantCulture));
                    item.SubItems.Add(disk.Model ?? string.Empty);
                    item.SubItems.Add(Pretty.Size(disk.Size));
                    item.SubItems.Add(disk.BusLabel);
                    item.SubItems.Add(Disks.VolumeLetters(disk.Index).Count.ToString(CultureInfo.InvariantCulture));
                    diskList.Items.Add(item);
                }

                if (disks.Count == 0)
                {
                    flashNote.Text = "No removable disk found. Connect a USB drive and choose Refresh disks.";
                    flashNote.ForeColor = Dim;
                }
                else
                {
                    flashNote.Text = disks.Count.ToString(CultureInfo.InvariantCulture) +
                                     " removable disk(s) found. Nothing is selected until you type its number.";
                    flashNote.ForeColor = Dim;
                }
            }
            catch (Exception ex)
            {
                flashNote.Text = "Could not list disks: " + ex.Message;
                flashNote.ForeColor = Bad;
            }
            ApplyAvailability();
        }

        private void SetActionState(Button button, bool available, Color back, string reason)
        {
            bool enabled = !busy && available;
            button.Enabled = enabled;
            button.BackColor = enabled ? back : DisabledBack;
            button.ForeColor = enabled ? Color.White : DisabledInk;
            if (tips != null)
            {
                string tip = enabled ? string.Empty : (busy ? "An action is already running." : (reason ?? string.Empty));
                tips.SetToolTip(button, tip);
            }
        }

        private void ApplyAvailability()
        {
            bool known = repoRoot != null;
            SetActionState(hostButton, known && composePresent && dockerDetail != null, AccentBack,
                composePresent ? "The Docker CLI was not found on PATH." : "compose.yaml is not present in the repository.");
            SetActionState(vboxButton, known && ovaPresent && vboxPath != null, AccentBack,
                vboxPath == null ? "VBoxManage was not found, so VirtualBox import is unavailable." : "The appliance file is missing: " + ApplianceOva());
            SetActionState(vmwareButton, known && ovaPresent && ovftoolPath != null && vmrunPath != null, PurpleBack,
                (ovftoolPath == null || vmrunPath == null) ? "VMware import needs both ovftool and vmrun." : "The appliance file is missing: " + ApplianceOva());
            SetActionState(refreshDisksButton, true, NeutralBack, string.Empty);

            string flashReason;
            SetActionState(flashButton, FlashReady(out flashReason), RedBack, flashReason);

            InstanceRecord selected = SelectedInstance();
            SetActionState(startButton, selected != null, GreenBack, "Select an instance first.");
            SetActionState(stopButton, selected != null, AmberBack, "Select an instance first.");
            SetActionState(openButton, selected != null && !string.IsNullOrEmpty(selected.Url), NeutralBack,
                selected == null ? "Select an instance first." : "This instance has no recorded URL.");
            SetActionState(copyButton, selected != null && !string.IsNullOrEmpty(selected.Url), NeutralBack,
                selected == null ? "Select an instance first." : "This instance has no recorded URL.");
            SetActionState(removeButton, selected != null, RedBack, "Select an instance first.");
        }

        private bool FlashReady(out string reason)
        {
            reason = string.Empty;
            if (repoRoot == null) { reason = "The repository root was not found."; return false; }
            ImageChoice choice = imageBox.SelectedItem as ImageChoice;
            if (choice == null) { reason = "Choose an image."; return false; }
            if (!File.Exists(choice.Path)) { reason = "The image is missing: " + choice.Path; return false; }

            int number;
            if (!int.TryParse(diskNumberBox.Text.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out number))
            {
                reason = "Type the disk number from the list.";
                return false;
            }

            DiskInfo disk = null;
            List<DiskInfo> disks = Disks.Removable();
            for (int i = 0; i < disks.Count; i++)
            {
                if (disks[i].Index == number) disk = disks[i];
            }
            if (disk == null) { reason = "Disk " + number.ToString() + " is not a removable disk in the list."; return false; }
            if (!string.Equals(confirmBox.Text, "ERASE", StringComparison.Ordinal))
            {
                reason = "Type ERASE to confirm that everything on the disk is erased.";
                return false;
            }
            if (new FileInfo(choice.Path).Length > disk.Size)
            {
                reason = "The image is larger than disk " + number.ToString() + ".";
                return false;
            }
            return true;
        }

        private void HostOnThisComputer()
        {
            if (repoRoot == null)
            {
                Fail("The repository root was not found.");
                return;
            }
            string compose = Path.Combine(repoRoot, "compose.yaml");
            if (!File.Exists(compose))
            {
                Fail("compose.yaml is not present at " + compose);
                return;
            }

            StartJob("Host on this computer", delegate
            {
                string project = Docker.ComposeProject(repoRoot, compose);
                Head("Compose project: " + project);
                Head("docker compose -f compose.yaml up -d");
                ProcessOutcome up = Docker.Compose(repoRoot, "", "up -d",
                    delegate(string line) { Out(line); }, delegate(string line) { Err(line); });
                if (up.ExitCode != 0)
                {
                    Fail("docker compose up exited with code " + up.ExitCode.ToString() +
                         ". The exact output is above. Nothing was recorded.");
                    return;
                }

                bool healthy = Docker.WaitForHealthy(HealthUrl, 180,
                    delegate(string line) { Out(line); }, null);
                Net.Health health = Net.Probe(HealthUrl, 3000);
                string version = Docker.VersionFromBody(health.Body);
                if (string.IsNullOrEmpty(version)) version = Repo.ReadVersion(repoRoot);

                string url = string.Empty;
                Net.Address lan = Net.LanAddress();
                if (lan != null) url = "http://" + lan.IPv4 + ":" + Port.ToString() + "/";
                else Warn("No local network address was found. The link is left empty.");

                InstanceRecord record = new InstanceRecord();
                record.Id = "docker:" + project;
                record.Name = project;
                record.Target = "docker";
                record.Version = version;
                record.Url = url;
                record.Port = Port;
                record.Project = project;
                record.CreatedUtc = DateTime.UtcNow.ToString("o");
                record.LastHealth = healthy ? "healthy" : "unreachable";
                record.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);

                if (healthy)
                {
                    Head("Health endpoint answered. Version " + version + ".");
                    if (url.Length > 0) Head("LAN address: " + url + " (" + lan.InterfaceName + ", " + lan.IPv4 + ")");
                }
                else
                {
                    Fail("The containers are running but http://127.0.0.1:8791/health did not answer. " +
                         "The instance was recorded so it can be stopped or removed from the Instances tab.");
                }

                OnUi(delegate
                {
                    RefreshInstances();
                    SetLink(hostLink, url);
                });
            });
        }

        private void ImportIntoVirtualBox()
        {
            if (vboxPath == null)
            {
                Fail("VBoxManage was not found, so VirtualBox import cannot run.");
                return;
            }
            if (!File.Exists(ApplianceOva()))
            {
                Fail("The appliance file is not present: " + ApplianceOva());
                return;
            }

            StartJob("Import appliance into VirtualBox", delegate
            {
                List<string> before = Hypervisors.VboxListVms(vboxPath);
                Head("VBoxManage import \"" + ApplianceOva() + "\"");
                ProcessOutcome import = Run.Execute(vboxPath, "import \"" + ApplianceOva() + "\"",
                    null, delegate(string line) { Out(line); }, delegate(string line) { Err(line); }, null, null);
                if (import.ExitCode != 0)
                {
                    Fail("VBoxManage import exited with code " + import.ExitCode.ToString() + ". The exact output is above.");
                    return;
                }

                List<string> after = Hypervisors.VboxListVms(vboxPath);
                string name = Hypervisors.NewVboxName(before, after);
                if (string.IsNullOrEmpty(name))
                {
                    Fail("The import command reported success but no new virtual machine appeared.");
                    return;
                }
                Head("Imported virtual machine: " + name);

                Head("VBoxManage startvm \"" + name + "\" --type headless");
                ProcessOutcome start = Run.Execute(vboxPath, "startvm \"" + name + "\" --type headless",
                    null, delegate(string line) { Out(line); }, delegate(string line) { Err(line); }, null, null);
                if (start.ExitCode != 0) Warn("The start command exited with code " + start.ExitCode.ToString() + ".");

                bool healthy = Docker.WaitForHealthy(HealthUrl, 240,
                    delegate(string line) { Out(line); }, null);
                string url = BuildUrl();

                InstanceRecord record = new InstanceRecord();
                record.Id = "virtualbox:" + name;
                record.Name = name;
                record.Target = "virtualbox";
                record.Version = Repo.ReadVersion(repoRoot);
                record.Url = url;
                record.Port = Port;
                record.Vm = name;
                record.CreatedUtc = DateTime.UtcNow.ToString("o");
                record.LastHealth = healthy ? "healthy" : "unreachable";
                record.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);

                if (healthy) Head("Health endpoint answered. URL: " + url);
                else Fail("The virtual machine started but the health endpoint did not answer. It was recorded so it can be stopped or removed.");

                OnUi(delegate
                {
                    RefreshInstances();
                    SetLink(applianceLink, url);
                });
            });
        }

        private void ImportIntoVmware()
        {
            if (ovftoolPath == null || vmrunPath == null)
            {
                Fail("VMware import needs both ovftool and vmrun. One of them was not found.");
                return;
            }
            if (!File.Exists(ApplianceOva()))
            {
                Fail("The appliance file is not present: " + ApplianceOva());
                return;
            }

            StartJob("Import appliance into VMware", delegate
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                string name = "Merlin Router Sandbox";
                string folder = Path.Combine(appData, "MerlinRouterSandbox", "vms", "vmware");
                Directory.CreateDirectory(folder);
                string vmx = Path.Combine(folder, "merlin-router-sandbox.vmx");

                if (File.Exists(vmx))
                {
                    Fail("A VMware machine already exists at " + vmx + ". Remove it from the Instances tab first.");
                    return;
                }

                Head("ovftool --acceptAllEulas --name=\"" + name + "\" \"" + ApplianceOva() + "\" \"" + vmx + "\"");
                ProcessOutcome import = Run.Execute(ovftoolPath,
                    "--acceptAllEulas --name=\"" + name + "\" \"" + ApplianceOva() + "\" \"" + vmx + "\"",
                    null, delegate(string line) { Out(line); }, delegate(string line) { Err(line); }, null, null);
                if (import.ExitCode != 0)
                {
                    Fail("ovftool exited with code " + import.ExitCode.ToString() + ". The exact output is above.");
                    return;
                }
                if (!File.Exists(vmx))
                {
                    Fail("ovftool reported success but no .vmx file appeared at " + vmx + ".");
                    return;
                }

                Head("vmrun -T ws start \"" + vmx + "\" nogui");
                ProcessOutcome start = Run.Execute(vmrunPath, "-T ws start \"" + vmx + "\" nogui",
                    null, delegate(string line) { Out(line); }, delegate(string line) { Err(line); }, null, null);
                if (start.ExitCode != 0) Warn("vmrun start exited with code " + start.ExitCode.ToString() + ".");

                bool healthy = Docker.WaitForHealthy(HealthUrl, 240,
                    delegate(string line) { Out(line); }, null);
                string url = BuildUrl();

                InstanceRecord record = new InstanceRecord();
                record.Id = "vmware:" + vmx.ToLowerInvariant();
                record.Name = name;
                record.Target = "vmware";
                record.Version = Repo.ReadVersion(repoRoot);
                record.Url = url;
                record.Port = Port;
                record.Vm = name;
                record.VmPath = vmx;
                record.CreatedUtc = DateTime.UtcNow.ToString("o");
                record.LastHealth = healthy ? "healthy" : "unreachable";
                record.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);

                if (healthy) Head("Health endpoint answered. URL: " + url);
                else Fail("The virtual machine started but the health endpoint did not answer. It was recorded so it can be stopped or removed.");

                OnUi(delegate
                {
                    RefreshInstances();
                    SetLink(applianceLink, url);
                });
            });
        }

        private string BuildUrl()
        {
            Net.Address lan = Net.LanAddress();
            if (lan == null)
            {
                Warn("No local network address was found. The link is left empty.");
                return string.Empty;
            }
            Head("Local network interface: " + lan.InterfaceName + " (" + lan.IPv4 + ")");
            return "http://" + lan.IPv4 + ":" + Port.ToString() + "/";
        }

        private void FlashSelectedDisk()
        {
            if (repoRoot == null)
            {
                Fail("The repository root was not found.");
                return;
            }
            ImageChoice choice = imageBox.SelectedItem as ImageChoice;
            if (choice == null || !File.Exists(choice.Path))
            {
                Fail("Select an image that exists.");
                return;
            }
            int number;
            if (!int.TryParse(diskNumberBox.Text.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out number))
            {
                Fail("Type the disk number from the list.");
                return;
            }
            List<DiskInfo> disks = Disks.Removable();
            DiskInfo disk = null;
            for (int i = 0; i < disks.Count; i++)
            {
                if (disks[i].Index == number) disk = disks[i];
            }
            if (disk == null)
            {
                Fail("Disk " + number.ToString() + " is not in the removable disk list.");
                return;
            }
            if (!string.Equals(confirmBox.Text, "ERASE", StringComparison.Ordinal))
            {
                Fail("Type ERASE exactly to confirm that everything on the disk is erased.");
                return;
            }

            DialogResult answer = MessageBox.Show(
                this,
                "Write " + choice.Label + " to disk " + number.ToString() + " (" + disk.Model + ", " +
                Pretty.Size(disk.Size) + ")?\n\nEverything on that disk will be erased. The image is read back and " +
                "verified byte for byte before success is reported.",
                "Confirm disk write",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2);
            if (answer != DialogResult.Yes) return;

            StartJob("Flash disk " + number.ToString(), delegate
            {
                if (Elevation.IsElevated())
                {
                    FlashInProcess(number, choice.Path);
                    return;
                }

                Head("Administrator rights are needed to write to a physical disk. Requesting the standard elevation prompt.");
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                string work = Path.Combine(appData, "MerlinRouterSandbox", "flash");
                Directory.CreateDirectory(work);
                string resultFile = Path.Combine(work, "result-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".txt");
                string progressFile = resultFile + ".progress";

                ProcessStartInfo info = new ProcessStartInfo(Application.ExecutablePath);
                info.Arguments = "--flash " + number.ToString() + " \"" + choice.Path + "\" \"" + resultFile + "\" \"" + progressFile + "\"";
                info.UseShellExecute = true;
                info.Verb = "runas";
                info.WorkingDirectory = repoRoot;

                int exitCode;
                try
                {
                    using (Process elevated = Process.Start(info))
                    {
                        if (elevated == null)
                        {
                            Fail("The elevated worker did not start.");
                            return;
                        }
                        int position = 0;
                        while (!elevated.WaitForExit(500))
                        {
                            TailProgress(progressFile, ref position);
                        }
                        TailProgress(progressFile, ref position);
                        exitCode = elevated.ExitCode;
                    }
                }
                catch (System.ComponentModel.Win32Exception ex)
                {
                    if (ex.NativeErrorCode == 1223)
                    {
                        Fail("Elevation was declined. Nothing was written to disk.");
                    }
                    else
                    {
                        Fail("The elevated worker could not start: " + ex.Message + ". Nothing was written to disk.");
                    }
                    return;
                }

                string result = File.Exists(resultFile) ? File.ReadAllText(resultFile) : string.Empty;
                if (exitCode == 0 && result.IndexOf("status=ok", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    string sha = ReadKey(result, "written-sha256");
                    Head("Flash verified: " + ReadKey(result, "message"));
                    Head("Written SHA-256: " + sha);
                    OnUi(delegate
                    {
                        flashNote.Text = "Verified on disk " + number.ToString() + ". Written SHA-256 " + sha + ".";
                        flashNote.ForeColor = Good;
                    });
                }
                else
                {
                    string message = ReadKey(result, "message");
                    if (string.IsNullOrEmpty(message)) message = "The elevated worker exited with code " + exitCode.ToString() + ".";
                    Fail("The flash did not pass verification: " + message);
                    OnUi(delegate
                    {
                        flashNote.Text = "Not verified. " + message;
                        flashNote.ForeColor = Bad;
                    });
                }
            });
        }

        private void FlashInProcess(int number, string imagePath)
        {
            Head("Running elevated. Writing disk " + number.ToString() + " now.");
            FlashOutcome outcome = DiskFlasher.Flash(number, imagePath, delegate(string line) { Out(line); });
            if (outcome.Ok)
            {
                Head("Flash verified in " + Pretty.Duration(outcome.Elapsed) + ". Written SHA-256: " + outcome.WrittenSha);
                OnUi(delegate
                {
                    flashNote.Text = "Verified on disk " + number.ToString() + ". Written SHA-256 " + outcome.WrittenSha + ".";
                    flashNote.ForeColor = Good;
                });
            }
            else
            {
                Fail(outcome.Message);
                OnUi(delegate
                {
                    flashNote.Text = "Not verified. " + outcome.Message;
                    flashNote.ForeColor = Bad;
                });
            }
        }

        private void TailProgress(string progressFile, ref int alreadyLogged)
        {
            if (!File.Exists(progressFile)) return;
            string[] lines;
            try
            {
                lines = File.ReadAllLines(progressFile);
            }
            catch
            {
                try
                {
                    using (FileStream stream = new FileStream(progressFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (StreamReader reader = new StreamReader(stream))
                    {
                        lines = reader.ReadToEnd().Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    }
                }
                catch
                {
                    return;
                }
            }
            for (int i = alreadyLogged; i < lines.Length; i++)
            {
                if (lines[i].Length > 0) Out(lines[i]);
            }
            if (lines.Length > alreadyLogged) alreadyLogged = lines.Length;
        }

        private static string ReadKey(string text, string key)
        {
            string[] lines = text.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < lines.Length; i++)
            {
                int equals = lines[i].IndexOf('=');
                if (equals <= 0) continue;
                if (string.Equals(lines[i].Substring(0, equals), key, StringComparison.OrdinalIgnoreCase))
                {
                    return lines[i].Substring(equals + 1);
                }
            }
            return string.Empty;
        }

        private void RefreshInstances()
        {
            instanceList.Items.Clear();
            for (int i = 0; i < store.Items.Count; i++)
            {
                InstanceRecord record = store.Items[i];
                ListViewItem item = new ListViewItem(record.Name ?? string.Empty);
                item.SubItems.Add(record.Target ?? string.Empty);
                item.SubItems.Add(record.Version ?? string.Empty);
                item.SubItems.Add(string.IsNullOrEmpty(record.LastHealth) ? "unknown" : record.LastHealth);
                item.SubItems.Add(record.Url ?? string.Empty);
                item.SubItems.Add(record.CreatedUtc ?? string.Empty);
                item.Tag = record.Id;
                instanceList.Items.Add(item);
            }
            ApplyAvailability();
            RefreshInstanceHealth();
        }

        private void RefreshInstanceHealth()
        {
            if (store.Items.Count == 0) return;
            List<InstanceRecord> snapshot = new List<InstanceRecord>(store.Items);
            Thread thread = new Thread(delegate()
            {
                List<string> ids = new List<string>();
                List<string> results = new List<string>();
                for (int i = 0; i < snapshot.Count; i++)
                {
                    ids.Add(snapshot[i].Id);
                    results.Add(InstanceOps.CheckHealth(snapshot[i]));
                }
                OnUi(delegate
                {
                    for (int i = 0; i < ids.Count; i++)
                    {
                        InstanceRecord current = store.Find(ids[i]);
                        if (current == null) continue;
                        current.LastHealth = results[i];
                        current.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                        UpdateInstanceRow(ids[i], results[i]);
                    }
                    store.Save();
                });
            });
            thread.IsBackground = true;
            thread.Start();
        }

        private void UpdateInstanceRow(string id, string health)
        {
            for (int i = 0; i < instanceList.Items.Count; i++)
            {
                if (string.Equals(Convert.ToString(instanceList.Items[i].Tag), id, StringComparison.OrdinalIgnoreCase))
                {
                    instanceList.Items[i].SubItems[3].Text = health;
                }
            }
        }

        private InstanceRecord SelectedInstance()
        {
            if (instanceList.SelectedItems.Count == 0) return null;
            string id = Convert.ToString(instanceList.SelectedItems[0].Tag);
            return store.Find(id);
        }

        private void StartSelectedInstance()
        {
            InstanceRecord record = SelectedInstance();
            if (record == null) return;
            StartJob("Start " + record.Name, delegate
            {
                Head("Starting instance " + record.Name + " (" + record.Target + ")");
                ProcessOutcome outcome = InstanceOps.Start(record, repoRoot,
                    delegate(string line) { Out(line); }, delegate(string line) { Err(line); });
                if (outcome.ExitCode != 0)
                {
                    Fail("Start exited with code " + outcome.ExitCode.ToString() + ". " + (outcome.Failure ?? string.Empty));
                    return;
                }
                bool healthy = Docker.WaitForHealthy(HealthUrl, 180, delegate(string line) { Out(line); }, null);
                record.LastHealth = healthy ? "healthy" : "unreachable";
                record.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);
                OnUi(delegate { RefreshInstances(); });
                if (!healthy) Warn("The instance started but the health endpoint did not answer.");
            });
        }

        private void StopSelectedInstance()
        {
            InstanceRecord record = SelectedInstance();
            if (record == null) return;
            StartJob("Stop " + record.Name, delegate
            {
                Head("Stopping instance " + record.Name + " (" + record.Target + ")");
                ProcessOutcome outcome = InstanceOps.Stop(record, repoRoot,
                    delegate(string line) { Out(line); }, delegate(string line) { Err(line); });
                if (outcome.ExitCode != 0)
                {
                    Fail("Stop exited with code " + outcome.ExitCode.ToString() + ". " + (outcome.Failure ?? string.Empty));
                    return;
                }
                record.LastHealth = "stopped";
                record.LastCheckedUtc = DateTime.UtcNow.ToString("o");
                store.Upsert(record);
                OnUi(delegate { RefreshInstances(); });
            });
        }

        private void RemoveSelectedInstance()
        {
            InstanceRecord record = SelectedInstance();
            if (record == null) return;

            DialogResult answer = MessageBox.Show(
                this,
                "Remove instance \"" + record.Name + "\" (" + record.Id + ")?\n\n" +
                InstanceOps.DescribeRemoval(record, repoRoot),
                "Remove instance",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2);
            if (answer != DialogResult.Yes) return;

            StartJob("Remove " + record.Name, delegate
            {
                Head("Removing instance " + record.Id);
                Head(InstanceOps.DescribeRemoval(record, repoRoot));
                ProcessOutcome outcome = InstanceOps.Remove(record, repoRoot,
                    delegate(string line) { Out(line); }, delegate(string line) { Err(line); });
                if (outcome.ExitCode != 0)
                {
                    Fail("Remove exited with code " + outcome.ExitCode.ToString() + ". " + (outcome.Failure ?? string.Empty));
                    return;
                }
                store.Remove(record.Id);
                Head("Instance record removed from " + store.FilePath);
                OnUi(delegate { RefreshInstances(); });
            });
        }

        private void OpenSelectedInstance()
        {
            InstanceRecord record = SelectedInstance();
            if (record == null || string.IsNullOrEmpty(record.Url)) return;
            OpenLink(record.Url);
        }

        private void CopySelectedLink()
        {
            InstanceRecord record = SelectedInstance();
            if (record == null || string.IsNullOrEmpty(record.Url)) return;
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    Clipboard.SetText(record.Url);
                    Head("Copied " + record.Url + " to the clipboard.");
                    return;
                }
                catch
                {
                    Thread.Sleep(120);
                }
            }
            Fail("The clipboard is busy. The link is " + record.Url);
        }

        private void OpenLink(string url)
        {
            if (string.IsNullOrEmpty(url)) return;
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(url);
                info.UseShellExecute = true;
                Process.Start(info);
            }
            catch (Exception ex)
            {
                Fail("Could not open " + url + ": " + ex.Message);
            }
        }

        private void SetLink(LinkLabel link, string url)
        {
            if (string.IsNullOrEmpty(url))
            {
                link.Visible = false;
                return;
            }
            link.Text = url;
            link.Visible = true;
            if (link == hostLink) hostUrl = url;
            if (link == applianceLink) applianceUrl = url;
        }

        public int TabCount { get { return tabs.TabPages.Count; } }

        public void SelectTab(int index)
        {
            if (index >= 0 && index < tabs.TabPages.Count) tabs.SelectedIndex = index;
        }

        public string ProbeReport()
        {
            StringBuilder report = new StringBuilder();
            report.AppendLine("repo-root=" + (repoRoot == null ? "missing" : "found"));
            report.AppendLine("repo=" + (repoRoot ?? string.Empty));
            report.AppendLine("window=" + Width.ToString() + "x" + Height.ToString());
            report.AppendLine("tabs=" + tabs.TabPages.Count.ToString());
            report.AppendLine("tab=" + tabs.TabPages[0].Text + "|" + tabs.TabPages[1].Text + "|" +
                              tabs.TabPages[2].Text + "|" + tabs.TabPages[3].Text);
            report.AppendLine("host-button=" + hostButton.Text + "|enabled=" + hostButton.Enabled.ToString() +
                              "|reason=" + (composePresent ? "compose present" : "compose.yaml missing"));
            report.AppendLine("vbox-button=" + vboxButton.Text + "|enabled=" + vboxButton.Enabled.ToString() +
                              "|reason=" + (vboxPath == null ? "VBoxManage missing" : "available"));
            report.AppendLine("vmware-button=" + vmwareButton.Text + "|enabled=" + vmwareButton.Enabled.ToString() +
                              "|reason=" + (ovftoolPath == null || vmrunPath == null ? "VMware tools missing" : "available"));
            report.AppendLine("flash-button=" + flashButton.Text + "|enabled=" + flashButton.Enabled.ToString());
            report.AppendLine("disks-listed=" + diskList.Items.Count.ToString());
            report.AppendLine("instances-listed=" + instanceList.Items.Count.ToString());
            report.AppendLine("instance-buttons=" + startButton.Text + "," + stopButton.Text + "," + openButton.Text +
                              "," + copyButton.Text + "," + removeButton.Text);
            report.AppendLine("docker=" + (dockerDetail ?? "missing"));
            report.AppendLine("vbox=" + (vboxPath ?? "missing"));
            report.AppendLine("vmware-ovftool=" + (ovftoolPath ?? "missing"));
            report.AppendLine("ova-present=" + ovaPresent.ToString());
            report.AppendLine("store=" + store.FilePath);
            report.AppendLine("log-visible=" + output.Visible.ToString());
            return report.ToString();
        }
    }
}



