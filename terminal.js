// Terminal engine: sets up xterm.js, handles the keyboard and runs commands from COMMANDS.

const PROMPT = `${CONFIG.user}@${CONFIG.host}:~$ `;
const FONT_FAMILY = '"IBM Plex Mono", "DejaVu Sans Mono", "Liberation Mono", monospace';
const FONT_SIZE = 14;

// Control characters and escape sequences that xterm.js sends in onData.
const KEY = {
  enter: "\r",
  backspace: "\x7f",
  backspaceAlternative: "\b",
  ctrlC: "\x03",
  ctrlL: "\x0c",
  arrowUp: "\x1b[A",
  arrowDown: "\x1b[B",
};

// ANSI sequences written to the terminal.
const ANSI = {
  clearScreenAndScrollback: "\x1b[2J\x1b[3J\x1b[H",
  eraseBelowCursor: "\x1b[J",
  cursorUp: (rows) => (rows > 0 ? `\x1b[${rows}A` : ""),
  green: (text) => `\x1b[32m${text}\x1b[39m`,
};

const terminal = new Terminal({
  fontFamily: FONT_FAMILY,
  fontSize: FONT_SIZE,
  lineHeight: 1.15,
  cursorStyle: "block",
  cursorBlink: true,
  theme: {
    background: "#0c0c0c",
    foreground: "#cccccc",
    cursor: "#cccccc",
    cursorAccent: "#0c0c0c",
    // Muted green, used only for "OK" in the boot messages.
    green: "#4e9a06",
  },
});
const fitAddon = new FitAddon.FitAddon();

// State of the line being typed.
let input = "";
const history = [];
// Position in `history` while browsing with the arrows; equal to history.length means the line being typed.
let historyPosition = 0;
// What was typed before browsing history started, restored when going back down past the newest entry.
let draft = "";

const shell = {
  get columns() {
    return terminal.cols;
  },
  clear() {
    terminal.write(ANSI.clearScreenAndScrollback);
  },
};

// xterm.js needs "\r\n" to move to the start of the next line; "\n" alone only moves down.
function writeLines(text) {
  terminal.write(text.replace(/\n/g, "\r\n") + "\r\n");
}

function showPrompt() {
  terminal.write(PROMPT);
}

// Boot screen of an imaginary system. "OK" is green, as in systemd.
function showBootMessages() {
  const okLabel = `[  ${ANSI.green("OK")}  ]`;
  writeLines([
    CONFIG.boot.issue,
    ...CONFIG.boot.completedUnits.map((unit) => `${okLabel} ${unit}`),
    "",
  ].join("\n"));
}

// Login message in the style of an SSH session.
function showLoginMessage() {
  const system = CONFIG.system;
  writeLines([
    `${system.kernelName} ${CONFIG.host} ${system.kernelRelease} ${system.kernelVersion} ${system.machine}`,
    `Last login: ${formatLoginDate(new Date())} from 127.0.0.1`,
    "Type 'help' for available commands.",
  ].join("\n"));
}

// Format used in the login message, e.g. "Sat Dec  5 23:45:12 2026".
function formatLoginDate(date) {
  const weekday = date.toLocaleString("en-US", { weekday: "short" });
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = String(date.getDate()).padStart(2, " ");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return `${weekday} ${month} ${day} ${time} ${date.getFullYear()}`;
}

// Replaces the typed text. Redraws the prompt too, so it works when the line wraps.
// Assumes one column per character (wide characters such as CJK are not handled).
function replaceInput(newInput) {
  const cursorOffset = PROMPT.length + [...input].length;
  // After the last column is filled, the cursor stays on the same row until the next character.
  const rowsBelowPromptStart = Math.max(0, Math.ceil(cursorOffset / terminal.cols) - 1);
  terminal.write(ANSI.cursorUp(rowsBelowPromptStart) + "\r" + ANSI.eraseBelowCursor + PROMPT + newInput);
  input = newInput;
}

function runCommandLine(line) {
  const [name, ...args] = line.trim().split(/\s+/);
  if (!name) {
    return;
  }
  if (!Object.hasOwn(COMMANDS, name)) {
    writeLines(`bash: ${name}: command not found`);
    return;
  }
  const output = COMMANDS[name].run(args, shell);
  if (output) {
    writeLines(output);
  }
}

function startNewLine() {
  input = "";
  draft = "";
  historyPosition = history.length;
  showPrompt();
}

function handleEnter() {
  terminal.write("\r\n");
  if (input.trim()) {
    history.push(input);
  }
  runCommandLine(input);
  startNewLine();
}

function handleBackspace() {
  if (input) {
    replaceInput([...input].slice(0, -1).join(""));
  }
}

function handleCtrlC() {
  terminal.write("^C\r\n");
  startNewLine();
}

// Like bash: clears the screen and keeps the line being typed.
function handleCtrlL() {
  shell.clear();
  showPrompt();
  terminal.write(input);
}

function showHistoryEntry(newPosition) {
  if (newPosition < 0 || newPosition > history.length) {
    return;
  }
  if (historyPosition === history.length) {
    draft = input;
  }
  historyPosition = newPosition;
  replaceInput(historyPosition === history.length ? draft : history[historyPosition]);
}

function isPrintable(character) {
  return character >= " " && character !== KEY.backspace;
}

function handleData(data) {
  switch (data) {
    case KEY.arrowUp:
      showHistoryEntry(historyPosition - 1);
      return;
    case KEY.arrowDown:
      showHistoryEntry(historyPosition + 1);
      return;
  }
  // Other escape sequences (left/right arrows, Home, function keys) are ignored.
  if (data.startsWith("\x1b")) {
    return;
  }
  // Pasted text arrives as one string, so handle it character by character.
  for (const character of data) {
    if (character === KEY.enter) handleEnter();
    else if (character === KEY.backspace || character === KEY.backspaceAlternative) handleBackspace();
    else if (character === KEY.ctrlC) handleCtrlC();
    else if (character === KEY.ctrlL) handleCtrlL();
    else if (isPrintable(character)) {
      input += character;
      terminal.write(character);
    }
  }
}

async function loadFont() {
  try {
    await document.fonts.load(`${FONT_SIZE}px "IBM Plex Mono"`);
  } catch {
    // The fallback fonts in FONT_FAMILY are used instead.
  }
}

async function start() {
  // Character cell size is measured when the terminal opens, so the font must be loaded first.
  await loadFont();

  terminal.loadAddon(fitAddon);
  terminal.loadAddon(new WebLinksAddon.WebLinksAddon());
  terminal.open(document.getElementById("terminal"));
  fitAddon.fit();
  window.addEventListener("resize", () => fitAddon.fit());

  terminal.onData(handleData);
  document.addEventListener("click", () => terminal.focus());

  showBootMessages();
  showLoginMessage();
  showPrompt();
  terminal.focus();
}

start();
