/**
 * Persistent Windows Win32 SendInput worker powered by .NET C# Add-Type inside Windows PowerShell.
 * v1.2 Turbo optimizations:
 * - Single-call batched SendInput for Unicode typing (100+ chars in < 2ms)
 * - Fast high-precision eased cursor glide (as fast as 45ms in Turbo mode)
 * - DPI-aware (PerMonitorV2), physical mouse takeover detection, and non-blocking Double-Escape monitor
 */
export const WIN32_WORKER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'

$csharp = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Automation;

public sealed class AetherUiaControl {
    public int index;
    public string role;
    public string name;
    public int x;
    public int y;
    public int width;
    public int height;
}

public static class AetherWin32 {
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public InputUnion u;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    public const uint INPUT_MOUSE = 0;
    public const uint INPUT_KEYBOARD = 1;

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint MOUSEEVENTF_HWHEEL = 0x01000;

    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_UNICODE = 0x0004;

    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern int GetWindowThreadProcessId(IntPtr hWnd, out int pid);

    public static string MapRole(ControlType ct) {
        if (ct == ControlType.Button) return "button";
        if (ct == ControlType.Hyperlink) return "link";
        if (ct == ControlType.CheckBox) return "checkbox";
        if (ct == ControlType.TabItem) return "tab";
        if (ct == ControlType.RadioButton) return "radio";
        if (ct == ControlType.MenuItem) return "menuitem";
        if (ct == ControlType.ListItem || ct == ControlType.TreeItem) return "listitem";
        if (ct == ControlType.Edit || ct == ControlType.ComboBox) return "input";
        return null;
    }

    public static List<AetherUiaControl> ScanForegroundControls(int selfPid, int maxControls, int timeoutMs) {
        var result = new List<AetherUiaControl>();
        try {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return result;
            int ownerPid = 0;
            GetWindowThreadProcessId(hwnd, out ownerPid);
            if (ownerPid <= 0 || ownerPid == selfPid) return result;

            var root = AutomationElement.FromHandle(hwnd);
            if (root == null) return result;

            var walker = TreeWalker.ControlViewWalker;
            var queue = new Queue<AutomationElement>();
            queue.Enqueue(root);
            var sw = Stopwatch.StartNew();
            int visited = 0;

            while (queue.Count > 0 && result.Count < maxControls && visited < 420 && sw.ElapsedMilliseconds < timeoutMs) {
                var el = queue.Dequeue();
                visited++;
                try {
                    if (el != root) {
                        var cur = el.Current;
                        if (!cur.IsOffscreen && cur.IsEnabled && !cur.IsPassword) {
                            string role = MapRole(cur.ControlType);
                            if (role != null) {
                                Rect r = cur.BoundingRectangle;
                                if (!r.IsEmpty && r.Width >= 8 && r.Height >= 8 && r.Width <= 2400 && r.Height <= 800 && Math.Abs(r.X) < 50000) {
                                    string nm = (cur.Name ?? "").Trim();
                                    if (nm.Length > 48) nm = nm.Substring(0, 48);
                                    result.Add(new AetherUiaControl {
                                        index = result.Count + 1,
                                        role = role,
                                        name = nm,
                                        x = (int)Math.Round(r.X + r.Width / 2.0),
                                        y = (int)Math.Round(r.Y + r.Height / 2.0),
                                        width = (int)Math.Round(r.Width),
                                        height = (int)Math.Round(r.Height)
                                    });
                                }
                            }
                        }
                    }
                    var child = walker.GetFirstChild(el);
                    int siblings = 0;
                    while (child != null && siblings < 64 && sw.ElapsedMilliseconds < timeoutMs) {
                        queue.Enqueue(child);
                        child = walker.GetNextSibling(child);
                        siblings++;
                    }
                } catch {
                    // Skip stale or unresponsive UIA nodes
                }
            }
        } catch {
            // Return whatever controls were collected safely
        }
        return result;
    }

    public static void InitDpi() {
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
        } catch {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    public static POINT GetPos() {
        POINT p;
        GetCursorPos(out p);
        return p;
    }

    public static bool SmoothMove(int targetX, int targetY, int durationMs, bool detectTakeover, int takeoverThresholdPx) {
        POINT start = GetPos();
        double totalDist = Math.Sqrt(Math.Pow(targetX - start.X, 2) + Math.Pow(targetY - start.Y, 2));
        if (durationMs <= 12 || totalDist < 8) {
            SetCursorPos(targetX, targetY);
            return true;
        }

        int steps = Math.Max(4, Math.Min(24, durationMs / 10));
        int stepDelay = Math.Max(4, durationMs / steps);
        int lastExpectedX = start.X;
        int lastExpectedY = start.Y;

        for (int i = 1; i <= steps; i++) {
            if (detectTakeover && i > 2) {
                POINT cur = GetPos();
                double dist = Math.Sqrt(Math.Pow(cur.X - lastExpectedX, 2) + Math.Pow(cur.Y - lastExpectedY, 2));
                if (dist > takeoverThresholdPx) {
                    return false;
                }
            }
            double t = (double)i / steps;
            double ease = t < 0.5 ? 4 * t * t * t : 1 - Math.Pow(-2 * t + 2, 3) / 2;
            int nx = (int)Math.Round(start.X + (targetX - start.X) * ease);
            int ny = (int)Math.Round(start.Y + (targetY - start.Y) * ease);
            SetCursorPos(nx, ny);
            lastExpectedX = nx;
            lastExpectedY = ny;
            Thread.Sleep(stepDelay);
        }
        SetCursorPos(targetX, targetY);
        return true;
    }

    public static void MouseButton(string button, bool down) {
        uint flag = MOUSEEVENTF_LEFTDOWN;
        if (button == "right") flag = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
        else if (button == "middle") flag = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
        else flag = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;

        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.dwFlags = flag;
        SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Click(string button, bool isDouble) {
        uint downFlag = button == "right" ? MOUSEEVENTF_RIGHTDOWN : (button == "middle" ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_LEFTDOWN);
        uint upFlag = button == "right" ? MOUSEEVENTF_RIGHTUP : (button == "middle" ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_LEFTUP);
        int sz = Marshal.SizeOf(typeof(INPUT));

        INPUT[] pair = new INPUT[2];
        pair[0].type = INPUT_MOUSE;
        pair[0].u.mi.dwFlags = downFlag;
        pair[1].type = INPUT_MOUSE;
        pair[1].u.mi.dwFlags = upFlag;
        SendInput(2, pair, sz);

        if (isDouble) {
            Thread.Sleep(45);
            SendInput(2, pair, sz);
        }
    }

    public static void Scroll(int deltaY, int deltaX) {
        int sz = Marshal.SizeOf(typeof(INPUT));
        if (deltaY != 0) {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
            inputs[0].u.mi.mouseData = unchecked((uint)(deltaY));
            SendInput(1, inputs, sz);
        }
        if (deltaX != 0) {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_HWHEEL;
            inputs[0].u.mi.mouseData = unchecked((uint)(deltaX));
            SendInput(1, inputs, sz);
        }
    }

    public static void TypeTextFast(string text) {
        if (string.IsNullOrEmpty(text)) return;
        List<INPUT> batch = new List<INPUT>(text.Length * 2);
        int sz = Marshal.SizeOf(typeof(INPUT));

        foreach (char ch in text) {
            if (ch == '\r') continue;
            if (ch == '\n' || ch == '\t') {
                ushort vk = ch == '\n' ? (ushort)0x0D : (ushort)0x09;
                INPUT down = new INPUT();
                down.type = INPUT_KEYBOARD;
                down.u.ki.wVk = vk;
                INPUT up = new INPUT();
                up.type = INPUT_KEYBOARD;
                up.u.ki.wVk = vk;
                up.u.ki.dwFlags = KEYEVENTF_KEYUP;
                batch.Add(down);
                batch.Add(up);
            } else {
                INPUT down = new INPUT();
                down.type = INPUT_KEYBOARD;
                down.u.ki.wScan = (ushort)ch;
                down.u.ki.dwFlags = KEYEVENTF_UNICODE;
                INPUT up = new INPUT();
                up.type = INPUT_KEYBOARD;
                up.u.ki.wScan = (ushort)ch;
                up.u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
                batch.Add(down);
                batch.Add(up);
            }

            // Flush in chunks of 128 events to stay safely within OS input queue limits
            if (batch.Count >= 128) {
                SendInput((uint)batch.Count, batch.ToArray(), sz);
                batch.Clear();
                Thread.Sleep(6);
            }
        }
        if (batch.Count > 0) {
            SendInput((uint)batch.Count, batch.ToArray(), sz);
        }
    }

    public static void PressCombo(ushort[] vks) {
        if (vks == null || vks.Length == 0) return;
        int sz = Marshal.SizeOf(typeof(INPUT));
        INPUT[] inputs = new INPUT[vks.Length * 2];
        for (int i = 0; i < vks.Length; i++) {
            inputs[i].type = INPUT_KEYBOARD;
            inputs[i].u.ki.wVk = vks[i];
        }
        for (int i = 0; i < vks.Length; i++) {
            int rev = vks.Length - 1 - i;
            inputs[vks.Length + i].type = INPUT_KEYBOARD;
            inputs[vks.Length + i].u.ki.wVk = vks[rev];
            inputs[vks.Length + i].u.ki.dwFlags = KEYEVENTF_KEYUP;
        }
        SendInput((uint)inputs.Length, inputs, sz);
    }

    public static bool IsEscapeDown() {
        return (GetAsyncKeyState(0x1B) & 0x8000) != 0;
    }
}
"@

Add-Type -TypeDefinition $csharp -Language CSharp -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase
[AetherWin32]::InitDpi()

$vkMap = @{
    'ctrl' = 0x11; 'control' = 0x11; 'lctrl' = 0xA2; 'rctrl' = 0xA3
    'alt' = 0x12; 'option' = 0x12
    'shift' = 0x10
    'win' = 0x5B; 'meta' = 0x5B; 'cmd' = 0x5B; 'super' = 0x5B; 'command' = 0x5B
    'enter' = 0x0D; 'return' = 0x0D
    'esc' = 0x1B; 'escape' = 0x1B
    'tab' = 0x09
    'space' = 0x20
    'backspace' = 0x08
    'delete' = 0x2E; 'del' = 0x2E
    'insert' = 0x2D; 'ins' = 0x2D
    'home' = 0x24; 'end' = 0x23
    'pageup' = 0x21; 'pgup' = 0x21; 'pagedown' = 0x22; 'pgdn' = 0x22
    'left' = 0x25; 'arrowleft' = 0x25
    'up' = 0x26; 'arrowup' = 0x26
    'right' = 0x27; 'arrowright' = 0x27
    'down' = 0x28; 'arrowdown' = 0x28
    'f1' = 0x70; 'f2' = 0x71; 'f3' = 0x72; 'f4' = 0x73
    'f5' = 0x74; 'f6' = 0x75; 'f7' = 0x76; 'f8' = 0x77
    'f9' = 0x78; 'f10' = 0x79; 'f11' = 0x7A; 'f12' = 0x7B
    'printscreen' = 0x2C; 'capslock' = 0x14
    'plus' = 0xBB; 'minus' = 0xBD; 'slash' = 0xBF
}

function Resolve-Vk([string]$name) {
    $k = $name.Trim().ToLowerInvariant()
    if ($vkMap.ContainsKey($k)) { return [uint16]$vkMap[$k] }
    if ($k.Length -eq 1) {
        $ch = [char]$k.ToUpperInvariant()
        $code = [int]$ch
        if (($code -ge 65 -and $code -le 90) -or ($code -ge 48 -and $code -le 57)) {
            return [uint16]$code
        }
    }
    return [uint16]0
}

$stdoutLock = New-Object object
function Write-JsonLine($obj) {
    $json = $obj | ConvertTo-Json -Compress -Depth 6
    [System.Threading.Monitor]::Enter($stdoutLock)
    try {
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
    } finally {
        [System.Threading.Monitor]::Exit($stdoutLock)
    }
}

$escRunspace = [runspacefactory]::CreateRunspace()
$escRunspace.Open()
$escPs = [powershell]::Create()
$escPs.Runspace = $escRunspace
[void]$escPs.AddScript({
    param($syncLock)
    $wasDown = $false
    $lastPressTicks = [int64]0
    while ($true) {
        $isDown = [AetherWin32]::IsEscapeDown()
        if ($isDown -and -not $wasDown) {
            $now = [DateTime]::UtcNow.Ticks
            $diffMs = ($now - $lastPressTicks) / 10000.0
            if ($lastPressTicks -gt 0 -and $diffMs -gt 40 -and $diffMs -lt 520) {
                [System.Threading.Monitor]::Enter($syncLock)
                try {
                    [Console]::Out.WriteLine('{"event":"double_escape"}')
                    [Console]::Out.Flush()
                } finally {
                    [System.Threading.Monitor]::Exit($syncLock)
                }
                $lastPressTicks = 0
            } else {
                $lastPressTicks = $now
            }
        }
        $wasDown = $isDown
        Start-Sleep -Milliseconds 25
    }
}).AddArgument($stdoutLock)
$null = $escPs.BeginInvoke()

Write-JsonLine @{ event = 'ready' }

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }

    $id = $null
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        $cmd = [string]$req.cmd

        switch ($cmd) {
            'ping' {
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'get_cursor' {
                $p = [AetherWin32]::GetPos()
                Write-JsonLine @{ id = $id; ok = $true; x = $p.X; y = $p.Y }
            }
            'scan_controls' {
                $selfPid = if ($null -ne $req.selfPid) { [int]$req.selfPid } else { 0 }
                $maxC = if ($null -ne $req.maxControls) { [int]$req.maxControls } else { 45 }
                $ctrls = [AetherWin32]::ScanForegroundControls($selfPid, $maxC, 260)
                Write-JsonLine @{ id = $id; ok = $true; controls = @($ctrls) }
            }
            'move' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 65 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $thresh = if ($null -ne $req.takeoverThreshold) { [int]$req.takeoverThreshold } else { 75 }
                $completed = [AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur, $detect, $thresh)
                $p = [AetherWin32]::GetPos()
                Write-JsonLine @{ id = $id; ok = $completed; takeover = (-not $completed); x = $p.X; y = $p.Y }
            }
            'click' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 55 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $thresh = if ($null -ne $req.takeoverThreshold) { [int]$req.takeoverThreshold } else { 75 }
                $completed = [AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur, $detect, $thresh)
                if (-not $completed) {
                    $p = [AetherWin32]::GetPos()
                    Write-JsonLine @{ id = $id; ok = $false; takeover = $true; x = $p.X; y = $p.Y }
                } else {
                    Start-Sleep -Milliseconds 12
                    $btn = if ($req.button) { [string]$req.button } else { 'left' }
                    $dbl = [bool]$req.double
                    [AetherWin32]::Click($btn, $dbl)
                    $p = [AetherWin32]::GetPos()
                    Write-JsonLine @{ id = $id; ok = $true; takeover = $false; x = $p.X; y = $p.Y }
                }
            }
            'drag' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 140 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $ok1 = [AetherWin32]::SmoothMove([int]$req.fromX, [int]$req.fromY, 60, $detect, 75)
                if (-not $ok1) {
                    Write-JsonLine @{ id = $id; ok = $false; takeover = $true }
                } else {
                    [AetherWin32]::MouseButton('left', $true)
                    Start-Sleep -Milliseconds 20
                    $ok2 = [AetherWin32]::SmoothMove([int]$req.toX, [int]$req.toY, $dur, $detect, 90)
                    [AetherWin32]::MouseButton('left', $false)
                    Write-JsonLine @{ id = $id; ok = $ok2; takeover = (-not $ok2) }
                }
            }
            'type' {
                if ([bool]$req.clearFirst) {
                    [AetherWin32]::PressCombo([uint16[]]@(0x11, 0x41))
                    Start-Sleep -Milliseconds 18
                    [AetherWin32]::PressCombo([uint16[]]@(0x08))
                    Start-Sleep -Milliseconds 18
                }
                [AetherWin32]::TypeTextFast([string]$req.text)
                if ([bool]$req.pressEnter) {
                    Start-Sleep -Milliseconds 16
                    [AetherWin32]::PressCombo([uint16[]]@(0x0D))
                }
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'key' {
                $vks = New-Object System.Collections.Generic.List[uint16]
                foreach ($k in $req.keys) {
                    $vk = Resolve-Vk ([string]$k)
                    if ($vk -ne 0) { $vks.Add($vk) }
                }
                if ($vks.Count -gt 0) {
                    [AetherWin32]::PressCombo($vks.ToArray())
                    Write-JsonLine @{ id = $id; ok = $true }
                } else {
                    Write-JsonLine @{ id = $id; ok = $false; error = 'No recognized virtual keys' }
                }
            }
            'scroll' {
                if ($null -ne $req.x -and $null -ne $req.y) {
                    [void][AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, 45, $false, 100)
                }
                $dy = if ($null -ne $req.deltaY) { [int]$req.deltaY } else { 0 }
                $dx = if ($null -ne $req.deltaX) { [int]$req.deltaX } else { 0 }
                [AetherWin32]::Scroll($dy, $dx)
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'exit' {
                Write-JsonLine @{ id = $id; ok = $true }
                break
            }
            default {
                Write-JsonLine @{ id = $id; ok = $false; error = "Unknown cmd: $cmd" }
            }
        }
    } catch {
        Write-JsonLine @{ id = $id; ok = $false; error = $_.Exception.Message }
    }
}
`;
