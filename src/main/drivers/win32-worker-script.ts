/**
 * Persistent Windows Win32 SendInput worker powered by .NET C# Add-Type inside Windows PowerShell.
 * Zero external dependencies, zero node-gyp compilation, DPI-aware, sub-5ms per desktop action,
 * Unicode keyboard typing, physical mouse takeover detection, and non-blocking Double-Escape monitoring.
 */
export const WIN32_WORKER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'

$csharp = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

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

    public static void InitDpi() {
        try {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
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
        if (durationMs <= 10) {
            SetCursorPos(targetX, targetY);
            return true;
        }

        int steps = Math.Max(6, Math.Min(40, durationMs / 12));
        int stepDelay = Math.Max(5, durationMs / steps);
        int lastExpectedX = start.X;
        int lastExpectedY = start.Y;

        for (int i = 1; i <= steps; i++) {
            if (detectTakeover && i > 2) {
                POINT cur = GetPos();
                double dist = Math.Sqrt(Math.Pow(cur.X - lastExpectedX, 2) + Math.Pow(cur.Y - lastExpectedY, 2));
                if (dist > takeoverThresholdPx) {
                    return false; // User physically took over the mouse
                }
            }
            double t = (double)i / steps;
            // Smooth easeInOutCubic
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
        MouseButton(button, true);
        Thread.Sleep(24);
        MouseButton(button, false);
        if (isDouble) {
            Thread.Sleep(70);
            MouseButton(button, true);
            Thread.Sleep(24);
            MouseButton(button, false);
        }
    }

    public static void Scroll(int deltaY, int deltaX) {
        if (deltaY != 0) {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
            inputs[0].u.mi.mouseData = unchecked((uint)(deltaY));
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
        if (deltaX != 0) {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_HWHEEL;
            inputs[0].u.mi.mouseData = unchecked((uint)(deltaX));
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
    }

    public static void TypeText(string text) {
        if (string.IsNullOrEmpty(text)) return;
        foreach (char ch in text) {
            if (ch == '\r') continue;
            if (ch == '\n') {
                SendVk(0x0D, false);
                SendVk(0x0D, true);
                Thread.Sleep(8);
                continue;
            }
            if (ch == '\t') {
                SendVk(0x09, false);
                SendVk(0x09, true);
                Thread.Sleep(8);
                continue;
            }
            INPUT[] inputs = new INPUT[2];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].u.ki.wScan = (ushort)ch;
            inputs[0].u.ki.dwFlags = KEYEVENTF_UNICODE;

            inputs[1].type = INPUT_KEYBOARD;
            inputs[1].u.ki.wScan = (ushort)ch;
            inputs[1].u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;

            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
            Thread.Sleep(4);
        }
    }

    public static void SendVk(ushort vk, bool keyUp) {
        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].u.ki.wVk = vk;
        inputs[0].u.ki.dwFlags = keyUp ? KEYEVENTF_KEYUP : 0;
        SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void PressCombo(ushort[] vks) {
        if (vks == null || vks.Length == 0) return;
        for (int i = 0; i < vks.Length; i++) {
            SendVk(vks[i], false);
            Thread.Sleep(15);
        }
        Thread.Sleep(25);
        for (int i = vks.Length - 1; i >= 0; i--) {
            SendVk(vks[i], true);
            Thread.Sleep(15);
        }
    }

    public static bool IsEscapeDown() {
        return (GetAsyncKeyState(0x1B) & 0x8000) != 0;
    }
}
"@

Add-Type -TypeDefinition $csharp -Language CSharp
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

# Background non-blocking Double-Escape detector thread (does not swallow single Esc!)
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
            'move' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 180 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $thresh = if ($null -ne $req.takeoverThreshold) { [int]$req.takeoverThreshold } else { 75 }
                $completed = [AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur, $detect, $thresh)
                $p = [AetherWin32]::GetPos()
                Write-JsonLine @{ id = $id; ok = $completed; takeover = (-not $completed); x = $p.X; y = $p.Y }
            }
            'click' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 160 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $thresh = if ($null -ne $req.takeoverThreshold) { [int]$req.takeoverThreshold } else { 75 }
                $completed = [AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur, $detect, $thresh)
                if (-not $completed) {
                    $p = [AetherWin32]::GetPos()
                    Write-JsonLine @{ id = $id; ok = $false; takeover = $true; x = $p.X; y = $p.Y }
                } else {
                    Start-Sleep -Milliseconds 30
                    $btn = if ($req.button) { [string]$req.button } else { 'left' }
                    $dbl = [bool]$req.double
                    [AetherWin32]::Click($btn, $dbl)
                    $p = [AetherWin32]::GetPos()
                    Write-JsonLine @{ id = $id; ok = $true; takeover = $false; x = $p.X; y = $p.Y }
                }
            }
            'drag' {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { 220 }
                $detect = if ($null -ne $req.detectTakeover) { [bool]$req.detectTakeover } else { $true }
                $ok1 = [AetherWin32]::SmoothMove([int]$req.fromX, [int]$req.fromY, 120, $detect, 75)
                if (-not $ok1) {
                    Write-JsonLine @{ id = $id; ok = $false; takeover = $true }
                } else {
                    [AetherWin32]::MouseButton('left', $true)
                    Start-Sleep -Milliseconds 40
                    $ok2 = [AetherWin32]::SmoothMove([int]$req.toX, [int]$req.toY, $dur, $detect, 90)
                    [AetherWin32]::MouseButton('left', $false)
                    Write-JsonLine @{ id = $id; ok = $ok2; takeover = (-not $ok2) }
                }
            }
            'type' {
                if ([bool]$req.clearFirst) {
                    [AetherWin32]::PressCombo([uint16[]]@(0x11, 0x41))
                    Start-Sleep -Milliseconds 35
                    [AetherWin32]::PressCombo([uint16[]]@(0x08))
                    Start-Sleep -Milliseconds 35
                }
                [AetherWin32]::TypeText([string]$req.text)
                if ([bool]$req.pressEnter) {
                    Start-Sleep -Milliseconds 30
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
                    [void][AetherWin32]::SmoothMove([int]$req.x, [int]$req.y, 80, $false, 100)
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
