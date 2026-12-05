import { execFile } from "node:child_process";

/** Close the dialog automatically after this long. */
const TIMEOUT_S = 300;

export type PromptText = { title: string; message: string; ok: string; cancel: string };

/**
 * Show a native text-input dialog. Resolves with the entered text (trimmed), or null when
 * cancelled / empty / timed out. Strings are passed as arguments or environment variables,
 * never interpolated into the script.
 */
export function promptText(text: PromptText): Promise<string | null> {
	return process.platform === "win32" ? promptWindows(text) : promptMac(text);
}

/**
 * JXA rather than AppleScript: AppleScript's `tell me to activate` takes ~2 s,
 * JXA's activate() brings the dialog to the front in ~0.3 s.
 */
const MAC_SCRIPT = `
function run(argv) {
	var app = Application.currentApplication();
	app.includeStandardAdditions = true;
	app.activate();
	var r = app.displayDialog(argv[1], {
		withTitle: argv[0],
		defaultAnswer: "",
		buttons: [argv[3], argv[2]],
		defaultButton: 2,
		cancelButton: 1,
		withIcon: "note",
		givingUpAfter: ${TIMEOUT_S}
	});
	return r.gaveUp ? "" : r.textReturned;
}`;

function promptMac(t: PromptText): Promise<string | null> {
	return new Promise((resolve) => {
		execFile(
			"/usr/bin/osascript",
			["-l", "JavaScript", "-e", MAC_SCRIPT, t.title, t.message, t.ok, t.cancel],
			{ timeout: (TIMEOUT_S + 10) * 1000 },
			(err, stdout) => {
				// Cancel → osascript exits with error -128.
				if (err) return resolve(null);
				resolve(stdout.replace(/\r?\n$/, "").trim() || null);
			},
		);
	});
}

const WIN_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$f = New-Object System.Windows.Forms.Form
$f.Text = $env:TC_TITLE; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'
$f.FormBorderStyle = 'FixedDialog'; $f.MinimizeBox = $false; $f.MaximizeBox = $false
$f.ClientSize = New-Object System.Drawing.Size(400, 110)
$l = New-Object System.Windows.Forms.Label; $l.Text = $env:TC_MESSAGE; $l.SetBounds(12, 12, 376, 20)
$t = New-Object System.Windows.Forms.TextBox; $t.SetBounds(12, 36, 376, 24)
$ok = New-Object System.Windows.Forms.Button; $ok.Text = $env:TC_OK; $ok.DialogResult = 'OK'; $ok.SetBounds(212, 72, 85, 28)
$c = New-Object System.Windows.Forms.Button; $c.Text = $env:TC_CANCEL; $c.DialogResult = 'Cancel'; $c.SetBounds(303, 72, 85, 28)
$f.Controls.AddRange(@($l, $t, $ok, $c)); $f.AcceptButton = $ok; $f.CancelButton = $c
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = ${TIMEOUT_S * 1000}
$timer.Add_Tick({ $f.DialogResult = 'Cancel'; $f.Close() }); $timer.Start()
$f.Add_Shown({ $f.Activate(); $t.Focus() })
if ($f.ShowDialog() -eq 'OK') {
	[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
	[Console]::Out.Write($t.Text)
}`;

function promptWindows(t: PromptText): Promise<string | null> {
	return new Promise((resolve) => {
		const encoded = Buffer.from(WIN_SCRIPT, "utf16le").toString("base64");
		execFile(
			"powershell.exe",
			["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
			{
				timeout: (TIMEOUT_S + 10) * 1000,
				windowsHide: true,
				env: { ...process.env, TC_TITLE: t.title, TC_MESSAGE: t.message, TC_OK: t.ok, TC_CANCEL: t.cancel },
			},
			(err, stdout) => {
				if (err) return resolve(null);
				resolve(stdout.trim() || null);
			},
		);
	});
}
