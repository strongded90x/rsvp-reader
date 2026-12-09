// RSVP Reader для Windows: окно WebView2 с интерфейсом, вшитым в exe.
// C# 5, собирается системным csc из .NET Framework 4 (см. build.mjs). Один файл RSVP-Reader.exe:
// внутри — интерфейс (app.zip), библиотеки WebView2 и иконка.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("RSVP Reader")]
[assembly: AssemblyProduct("RSVP Reader")]
[assembly: AssemblyDescription("Быстрое чтение по одному слову")]
[assembly: AssemblyVersion("__VERSION__.0")]
[assembly: AssemblyFileVersion("__VERSION__.0")]

namespace RsvpReader
{
    static class Program
    {
        public static readonly string Version = typeof(Program).Assembly.GetName().Version.ToString(3);
        public const string Name = "RSVP Reader";
        public static readonly string AppDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RSVP Reader");
        public static readonly string InstallDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "RSVP Reader");
        public static readonly string[] BookExts = { ".epub", ".fb2", ".fbz", ".txt", ".pdf", ".html", ".htm", ".md" };
        const string PipeName = "RSVP-Reader-pipe";
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += ResolveEmbedded;
            // чёткий текст при масштабе 125–200 %: без этого Windows растягивает окно картинкой
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch { } }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (Array.IndexOf(args, "--uninstall") >= 0) { Installer.Uninstall(); return; }
            var paths = new List<string>();
            foreach (var a in args) if (!a.StartsWith("--") && File.Exists(a)) paths.Add(Path.GetFullPath(a));

            bool created;
            using (var mutex = new Mutex(true, "Local\\RSVP-Reader-single-instance", out created))
            {
                if (!created)
                {
                    // уже открыто — передаём файлы работающей копии (или просто «покажись»)
                    try
                    {
                        using (var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                        {
                            pipe.Connect(1500);
                            var b = Encoding.UTF8.GetBytes(paths.Count > 0 ? string.Join("\n", paths) : "show");
                            pipe.Write(b, 0, b.Length);
                        }
                    }
                    catch { }
                    return;
                }
                if (Installer.MaybeInstall(args, paths)) return;
                var form = new MainForm(paths);
                StartPipe(form);
                Application.Run(form);
            }
        }

        static void StartPipe(MainForm form)
        {
            var t = new Thread(() =>
            {
                while (true)
                {
                    try
                    {
                        using (var pipe = new NamedPipeServerStream(PipeName, PipeDirection.In))
                        {
                            pipe.WaitForConnection();
                            var ms = new MemoryStream();
                            pipe.CopyTo(ms);
                            var msg = Encoding.UTF8.GetString(ms.ToArray());
                            form.BeginInvoke(new Action(() => form.FromOutside(msg)));
                        }
                    }
                    catch { Thread.Sleep(500); }
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        static readonly Dictionary<string, Assembly> loaded = new Dictionary<string, Assembly>();
        static Assembly ResolveEmbedded(object sender, ResolveEventArgs e)
        {
            var name = new AssemblyName(e.Name).Name;
            lock (loaded)
            {
                Assembly a;
                if (loaded.TryGetValue(name, out a)) return a;
                var buf = Resource(name + ".dll");
                if (buf == null) return null;
                a = Assembly.Load(buf);
                loaded[name] = a;
                return a;
            }
        }

        public static byte[] Resource(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return null;
                var ms = new MemoryStream();
                s.CopyTo(ms);
                return ms.ToArray();
            }
        }

        public static Icon AppIcon()
        {
            var b = Resource("rsvp.ico");
            return b == null ? SystemIcons.Application : new Icon(new MemoryStream(b));
        }
    }

    /** Установка в профиль пользователя: копия exe, ярлыки, «Открыть с помощью». Без прав администратора. */
    static class Installer
    {
        public static string InstalledExe { get { return Path.Combine(Program.InstallDir, "RSVP Reader.exe"); } }
        static string StartLnk { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "RSVP Reader.lnk"); } }
        static string DesktopLnk { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "RSVP Reader.lnk"); } }
        const string ProgId = "RSVPReader.Book";

        public static bool MaybeInstall(string[] args, List<string> paths)
        {
            var self = Assembly.GetExecutingAssembly().Location;
            bool portable = File.Exists(Path.Combine(Path.GetDirectoryName(self), "portable.txt"));
            if (portable || string.Equals(Path.GetFullPath(self), Path.GetFullPath(InstalledExe), StringComparison.OrdinalIgnoreCase)) return false;
            if (Array.IndexOf(args, "--no-install") >= 0) return false;

            bool update = File.Exists(InstalledExe);
            var text = update
                ? "RSVP Reader уже установлен. Обновить его до версии " + Program.Version + "?\n\nКниги и прогресс сохранятся."
                : "Установить RSVP Reader на этот компьютер?\n\nОн появится в меню «Пуск» и на рабочем столе, а книги можно будет открывать двойным щелчком через «Открыть с помощью». Права администратора не нужны.\n\n«Нет» — просто запустить без установки.";
            var r = MessageBox.Show(text, Program.Name, MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
            if (r == DialogResult.Cancel) return true;
            if (r == DialogResult.No) return false;
            try
            {
                Directory.CreateDirectory(Program.InstallDir);
                foreach (var p in Process.GetProcessesByName("RSVP Reader"))
                    if (p.Id != Process.GetCurrentProcess().Id) { try { p.CloseMainWindow(); if (!p.WaitForExit(3000)) p.Kill(); } catch { } }
                File.Copy(self, InstalledExe, true);
                Shortcut(StartLnk);
                if (!update) Shortcut(DesktopLnk);
                Register();
                var args2 = new StringBuilder();
                foreach (var p in paths) args2.Append('"').Append(p).Append("\" ");
                Process.Start(new ProcessStartInfo(InstalledExe, args2.ToString()) { WorkingDirectory = Program.InstallDir });
            }
            catch (Exception e)
            {
                MessageBox.Show("Не удалось установить: " + e.Message, Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
            return true;
        }

        static void Shortcut(string lnk)
        {
            var t = Type.GetTypeFromProgID("WScript.Shell");
            var sh = Activator.CreateInstance(t);
            var sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { lnk });
            var st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { InstalledExe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { Program.InstallDir });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "Быстрое чтение по одному слову" });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { InstalledExe + ",0" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }

        /** Книги появляются в «Открыть с помощью»; программы по умолчанию не перехватываем. */
        static void Register()
        {
            var cmd = "\"" + InstalledExe + "\" \"%1\"";
            using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + ProgId))
            {
                k.SetValue("", "Книга");
                k.SetValue("FriendlyTypeName", "Книга");
                using (var i = k.CreateSubKey("DefaultIcon")) i.SetValue("", "\"" + InstalledExe + "\",0");
                using (var c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", cmd);
            }
            using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\Applications\RSVP Reader.exe"))
            {
                k.SetValue("FriendlyAppName", Program.Name);
                using (var c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", cmd);
                using (var s = k.CreateSubKey("SupportedTypes")) foreach (var e in Program.BookExts) s.SetValue(e, "");
            }
            foreach (var e in Program.BookExts)
                using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + e + @"\OpenWithProgids")) k.SetValue(ProgId, new byte[0], RegistryValueKind.None);
            using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RSVPReader"))
            {
                k.SetValue("DisplayName", Program.Name);
                k.SetValue("DisplayVersion", Program.Version);
                k.SetValue("Publisher", Program.Name);
                k.SetValue("DisplayIcon", InstalledExe);
                k.SetValue("InstallLocation", Program.InstallDir);
                k.SetValue("UninstallString", "\"" + InstalledExe + "\" --uninstall");
                k.SetValue("NoModify", 1);
                k.SetValue("NoRepair", 1);
            }
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }

        [DllImport("shell32.dll")] static extern void SHChangeNotify(int eventId, int flags, IntPtr item1, IntPtr item2);

        public static void Uninstall()
        {
            var r = MessageBox.Show("Удалить RSVP Reader с этого компьютера?\n\n«Да» — удалить вместе с библиотекой и прогрессом.\n«Нет» — удалить программу, но оставить библиотеку (вернётся при повторной установке).",
                Program.Name, MessageBoxButtons.YesNoCancel, MessageBoxIcon.Warning);
            if (r == DialogResult.Cancel) return;
            try { File.Delete(StartLnk); } catch { }
            try { File.Delete(DesktopLnk); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\" + ProgId, false); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\Applications\RSVP Reader.exe", false); } catch { }
            foreach (var e in Program.BookExts)
                try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\" + e + @"\OpenWithProgids", true)) if (k != null) k.DeleteValue(ProgId, false); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RSVPReader", false); } catch { }
            // exe нельзя удалить, пока он работает: поручаем это cmd после выхода
            var cmd = "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + Program.InstallDir + "\"";
            if (r == DialogResult.Yes) cmd += " & rmdir /s /q \"" + Program.AppDir + "\"";
            Process.Start(new ProcessStartInfo("cmd.exe", cmd) { CreateNoWindow = true, UseShellExecute = false });
        }
    }

    class MainForm : Form
    {
        WebView2 web;
        readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
        readonly List<string> pendingFiles;
        bool ready;
        // полноэкранный режим (Fullscreen API страницы → окно без рамки на весь монитор)
        bool full;
        FormWindowState prevState;
        Rectangle prevBounds;

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        public MainForm(List<string> paths)
        {
            pendingFiles = paths;
            Text = Program.Name;
            Icon = Program.AppIcon();
            BackColor = Color.FromArgb(13, 13, 15);
            MinimumSize = new Size(560, 420);
            KeyPreview = true;
            LoadBounds();
            TitleBar(BackColor, Color.FromArgb(236, 236, 234), true);

            LoadApp();
            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(web);
            Load += async (s, e) => await InitWeb();
        }

        void LoadApp()
        {
            var zip = Program.Resource("app.zip");
            using (var z = new ZipArchive(new MemoryStream(zip), ZipArchiveMode.Read))
                foreach (var en in z.Entries)
                {
                    if (en.FullName.EndsWith("/")) continue;
                    using (var s = en.Open()) { var ms = new MemoryStream(); s.CopyTo(ms); files["/" + en.FullName.Replace('\\', '/')] = ms.ToArray(); }
                }
        }

        async Task InitWeb()
        {
            try
            {
                var bin = Path.Combine(Program.AppDir, "bin", Program.Version);
                Directory.CreateDirectory(bin);
                var loader = Path.Combine(bin, "WebView2Loader.dll");
                if (!File.Exists(loader)) File.WriteAllBytes(loader, Program.Resource("WebView2Loader.dll"));
                CoreWebView2Environment.SetLoaderDllFolderPath(bin);
                var opts = new CoreWebView2EnvironmentOptions("--disable-features=msSmartScreenProtection");
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.AppDir, "WebView2"), opts);
                await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Не удалось запустить WebView2 (движок Edge).\n\nУстановите «Microsoft Edge WebView2 Runtime» с сайта Microsoft и запустите RSVP Reader снова.\n\n" + ex.Message, Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }
            var core = web.CoreWebView2;
            var st = core.Settings;
            bool dev = Array.IndexOf(Environment.GetCommandLineArgs(), "--devtools") > 0;
            st.AreDevToolsEnabled = dev;
            st.AreDefaultContextMenusEnabled = true;
            st.IsStatusBarEnabled = false;
            st.IsZoomControlEnabled = false;
            st.AreBrowserAcceleratorKeysEnabled = dev;
            st.IsGeneralAutofillEnabled = false;
            st.IsPasswordAutosaveEnabled = false;
            core.AddWebResourceRequestedFilter("http://app.localhost/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += OnResource;
            core.WebMessageReceived += OnMessage;
            core.DocumentTitleChanged += (s, e) => { Text = core.DocumentTitle; };
            core.ContainsFullScreenElementChanged += (s, e) => SetFull(core.ContainsFullScreenElement);
            core.PermissionRequested += (s, e) =>
            {
                bool ours = e.Uri.StartsWith("http://app.localhost/");
                e.State = ours && e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            };
            core.NewWindowRequested += (s, e) => { e.Handled = true; OpenExternal(e.Uri); };
            core.NavigationStarting += (s, e) =>
            {
                if (e.Uri.StartsWith("http://app.localhost/")) return;
                // файл, брошенный мимо зоны страницы, WebView2 пытается открыть как страницу
                e.Cancel = true;
                if (e.Uri.StartsWith("file:///"))
                {
                    try { SendFile(new Uri(e.Uri).LocalPath); } catch { }
                }
                else OpenExternal(e.Uri);
            };
            core.Navigate("http://app.localhost/index.html");
        }

        static readonly Dictionary<string, string> Mime = new Dictionary<string, string> {
            { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" }, { ".css", "text/css; charset=utf-8" },
            { ".svg", "image/svg+xml" }, { ".png", "image/png" }, { ".json", "application/json" }, { ".ico", "image/x-icon" } };

        void OnResource(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            var uri = new Uri(e.Request.Uri);
            var p = uri.AbsolutePath == "/" ? "/index.html" : Uri.UnescapeDataString(uri.AbsolutePath);
            byte[] data;
            var env = web.CoreWebView2.Environment;
            if (files.TryGetValue(p, out data))
            {
                string type;
                if (!Mime.TryGetValue(Path.GetExtension(p), out type)) type = "application/octet-stream";
                e.Response = env.CreateWebResourceResponse(new MemoryStream(data), 200, "OK", "Content-Type: " + type + "\r\nCache-Control: no-cache");
            }
            else e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "");
        }

        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            var m = MiniJson.Parse(e.WebMessageAsJson);
            switch (m.Str("cmd"))
            {
                case "ready":
                    ready = true;
                    foreach (var f in pendingFiles) SendFile(f);
                    pendingFiles.Clear();
                    break;
                case "theme":
                    TitleBar(ParseColor(m.Str("bg"), BackColor), ParseColor(m.Str("fg"), ForeColor), m.Str("dark") == "true");
                    break;
                case "fullscreen":
                    SetFull(m.Str("on") == "true");
                    break;
                case "open":
                    OpenExternal(m.Str("url"));
                    break;
                case "fetch":
                    Fetch(m.Str("id"), m.Str("url"));
                    break;
            }
        }

        void TitleBar(Color bg, Color fg, bool dark)
        {
            BackColor = bg;
            if (web != null) web.DefaultBackgroundColor = bg;
            if (!IsHandleCreated) { HandleCreated += (s, e) => TitleBar(bg, fg, dark); return; }
            int d = dark ? 1 : 0;
            int cap = bg.R | (bg.G << 8) | (bg.B << 16);
            int txt = fg.R | (fg.G << 8) | (fg.B << 16);
            try { DwmSetWindowAttribute(Handle, 20, ref d, 4); } catch { }   // тёмная рамка
            try { DwmSetWindowAttribute(Handle, 35, ref cap, 4); } catch { } // цвет заголовка (Windows 11)
            try { DwmSetWindowAttribute(Handle, 36, ref txt, 4); } catch { } // цвет текста заголовка
        }

        static Color ParseColor(string s, Color def)
        {
            try { if (s.StartsWith("#") && s.Length == 7) return ColorTranslator.FromHtml(s); } catch { }
            return def;
        }

        void SetFull(bool on)
        {
            if (on == full) return;
            full = on;
            if (on)
            {
                prevState = WindowState;
                prevBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = Screen.FromControl(this).Bounds;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = prevBounds;
                WindowState = prevState;
            }
            Send("{\"e\":\"fullscreen\",\"on\":" + (on ? "true" : "false") + "}");
        }

        /** Скачивание статьи/книги по ссылке: в C#, потому что у страницы нет доступа к чужим сайтам (CORS). */
        void Fetch(string id, string url)
        {
            Task.Run(() =>
            {
                string reply;
                try
                {
                    if (!(url.StartsWith("http://") || url.StartsWith("https://"))) throw new Exception("Нужна ссылка http(s)://");
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)12288;
                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
                    req.Accept = "text/html,application/xhtml+xml,application/epub+zip,application/pdf,*/*;q=0.8";
                    req.Headers["Accept-Language"] = "ru,en;q=0.8";
                    req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
                    req.Timeout = 30000;
                    req.AllowAutoRedirect = true;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var s = resp.GetResponseStream())
                    {
                        var ms = new MemoryStream();
                        var buf = new byte[65536];
                        int n;
                        while ((n = s.Read(buf, 0, buf.Length)) > 0)
                        {
                            ms.Write(buf, 0, n);
                            if (ms.Length > 200L * 1024 * 1024) throw new Exception("Файл больше 200 МБ");
                        }
                        reply = "{\"re\":" + id + ",\"data\":\"" + Convert.ToBase64String(ms.ToArray()) + "\"}";
                    }
                }
                catch (WebException ex)
                {
                    var r = ex.Response as HttpWebResponse;
                    reply = "{\"re\":" + id + ",\"error\":" + Json(r != null ? "Сайт ответил ошибкой " + (int)r.StatusCode : "Нет связи с сайтом: " + ex.Message) + "}";
                }
                catch (Exception ex)
                {
                    reply = "{\"re\":" + id + ",\"error\":" + Json(ex.Message) + "}";
                }
                BeginInvoke(new Action(() => Send(reply)));
            });
        }

        void SendFile(string path)
        {
            if (!ready) { pendingFiles.Add(path); return; }
            try
            {
                var info = new FileInfo(path);
                if (info.Length > 200L * 1024 * 1024) throw new Exception("Файл больше 200 МБ");
                var b64 = Convert.ToBase64String(File.ReadAllBytes(path));
                Send("{\"e\":\"file\",\"name\":" + Json(info.Name) + ",\"data\":\"" + b64 + "\"}");
            }
            catch (Exception ex)
            {
                Send("{\"e\":\"error\",\"message\":" + Json("Не удалось открыть «" + Path.GetFileName(path) + "»: " + ex.Message) + "}");
            }
        }

        static void OpenExternal(string url)
        {
            if (url != null && (url.StartsWith("https://") || url.StartsWith("http://")))
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        void Send(string json)
        {
            if (web != null && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json);
        }

        public void FromOutside(string msg)
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            BringToFront();
            if (msg == "show") return;
            foreach (var p in msg.Split('\n')) if (p.Length > 0) SendFile(p);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (full) SetFull(false);
            SaveBounds();
            base.OnFormClosing(e);
        }

        void LoadBounds()
        {
            StartPosition = FormStartPosition.CenterScreen;
            var wa = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min(1180, wa.Width - 80), Math.Min(800, wa.Height - 60));
            try
            {
                var p = File.ReadAllText(Path.Combine(Program.AppDir, "window.txt")).Split(',');
                var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
                foreach (var s in Screen.AllScreens)
                    if (s.WorkingArea.IntersectsWith(r)) { StartPosition = FormStartPosition.Manual; Bounds = r; break; }
                if (p.Length > 4 && p[4] == "max") WindowState = FormWindowState.Maximized;
            }
            catch { }
        }

        void SaveBounds()
        {
            try
            {
                Directory.CreateDirectory(Program.AppDir);
                var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                File.WriteAllText(Path.Combine(Program.AppDir, "window.txt"), r.X + "," + r.Y + "," + r.Width + "," + r.Height + "," + (WindowState == FormWindowState.Maximized ? "max" : "n"));
            }
            catch { }
        }

        static string Json(string s)
        {
            var sb = new StringBuilder("\"");
            foreach (var c in s ?? "")
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < 32) sb.AppendFormat("\\u{0:x4}", (int)c);
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }
    }

    /** Мини-разбор JSON-объекта верхнего уровня: строки и числа (больше мосту не нужно). */
    class MiniJson
    {
        readonly Dictionary<string, string> v = new Dictionary<string, string>();
        public string Str(string k) { string s; return v.TryGetValue(k, out s) ? s : ""; }

        public static MiniJson Parse(string s)
        {
            var j = new MiniJson();
            int i = 0;
            Ws(s, ref i);
            if (i >= s.Length || s[i] != '{') return j;
            i++;
            while (i < s.Length)
            {
                Ws(s, ref i);
                if (i >= s.Length || s[i] == '}') break;
                var key = ReadStr(s, ref i);
                Ws(s, ref i); i++; Ws(s, ref i);
                string val;
                if (s[i] == '"') val = ReadStr(s, ref i);
                else
                {
                    int st = i, depth = 0;
                    while (i < s.Length && (depth > 0 || (s[i] != ',' && s[i] != '}')))
                    {
                        if (s[i] == '{' || s[i] == '[') depth++;
                        if (s[i] == '}' || s[i] == ']') depth--;
                        i++;
                    }
                    val = s.Substring(st, i - st).Trim();
                }
                j.v[key] = val;
                Ws(s, ref i);
                if (i < s.Length && s[i] == ',') i++;
            }
            return j;
        }

        static void Ws(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

        static string ReadStr(string s, ref int i)
        {
            var sb = new StringBuilder();
            i++;
            while (i < s.Length && s[i] != '"')
            {
                if (s[i] == '\\')
                {
                    i++;
                    char c = s[i];
                    if (c == 'n') sb.Append('\n');
                    else if (c == 't') sb.Append('\t');
                    else if (c == 'r') sb.Append('\r');
                    else if (c == 'b') sb.Append('\b');
                    else if (c == 'f') sb.Append('\f');
                    else if (c == 'u') { sb.Append((char)Convert.ToInt32(s.Substring(i + 1, 4), 16)); i += 4; }
                    else sb.Append(c);
                }
                else sb.Append(s[i]);
                i++;
            }
            i++;
            return sb.ToString();
        }
    }
}
