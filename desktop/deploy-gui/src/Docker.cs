// Docker helpers. Every compose invocation carries the project name that this
// program recorded, so start, stop and remove only touch the instance it made.

using System;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace MerlinRouterSandbox.Desktop
{
    public static class Docker
    {
        public static string Version()
        {
            ProcessOutcome outcome = Run.Execute("docker", "--version", null, null, null, null, null);
            if (outcome.ExitCode == 0) return "available";
            return null;
        }

        public static string VersionDetail()
        {
            StringBuilder text = new StringBuilder();
            ProcessOutcome outcome = Run.Execute("docker", "--version", null,
                delegate(string line) { text.AppendLine(line); },
                delegate(string line) { text.AppendLine(line); }, null, null);
            if (outcome.ExitCode != 0) return null;
            return text.ToString().Trim();
        }

        public static string ComposeProject(string repoRoot, string composePath)
        {
            try
            {
                if (System.IO.File.Exists(composePath))
                {
                    string text = System.IO.File.ReadAllText(composePath);
                    Match match = Regex.Match(text, "(?m)^name\\s*:\\s*[\"']?([A-Za-z0-9][A-Za-z0-9_.-]*)");
                    if (match.Success) return match.Groups[1].Value;
                }
            }
            catch
            {
                // Falls back to the folder name below.
            }

            string folder = System.IO.Path.GetFileName(repoRoot.TrimEnd('\\'));
            if (string.IsNullOrEmpty(folder)) folder = "merlin-router-sandbox";
            folder = folder.ToLowerInvariant();
            folder = Regex.Replace(folder, "[^a-z0-9_-]", "-");
            if (folder.Length == 0) folder = "merlin-router-sandbox";
            return folder;
        }

        public static ProcessOutcome Compose(string repoRoot, string project, string arguments,
            Action<string> outLine, Action<string> errLine)
        {
            string commandLine = "docker compose -f \"compose.yaml\"";
            if (!string.IsNullOrEmpty(project)) commandLine += " -p \"" + project + "\"";
            commandLine += " " + arguments;
            return Run.Shell(commandLine, repoRoot, outLine, errLine, null, null);
        }

        public static bool WaitForHealthy(string url, int seconds, Action<string> log, Func<bool> stop)
        {
            DateTime deadline = DateTime.UtcNow.AddSeconds(seconds);
            int attempt = 0;
            while (DateTime.UtcNow < deadline)
            {
                if (stop != null && stop()) return false;
                attempt++;
                Net.Health health = Net.Probe(url, 2500);
                if (health.Ok)
                {
                    if (log != null) log("Health check passed after " + attempt.ToString() + " probe(s): " + url);
                    return true;
                }
                if (log != null && attempt % 5 == 1)
                {
                    string reason = string.IsNullOrEmpty(health.Error) ? "no response" : health.Error;
                    log("Waiting for " + url + " (" + reason + ")");
                }
                Thread.Sleep(2000);
            }
            if (log != null) log("Health check did not pass within " + seconds.ToString() + " seconds: " + url);
            return false;
        }

        public static string VersionFromBody(string body)
        {
            if (string.IsNullOrEmpty(body)) return null;
            Match match = Regex.Match(body, "\"version\"\\s*:\\s*\"([^\"]+)\"");
            return match.Success ? match.Groups[1].Value : null;
        }
    }
}
