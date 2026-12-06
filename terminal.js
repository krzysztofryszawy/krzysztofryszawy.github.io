// Terminal engine: sets up xterm.js, handles the keyboard and runs commands from COMMANDS.
// Entry point of the page, loaded as an ES module by index.html.

import { Terminal } from "./vendor/xterm/xterm.mjs";
import { FitAddon } from "./vendor/xterm/addon-fit.mjs";
import { WebLinksAddon } from "./vendor/xterm/addon-web-links.mjs";
import { CONFIG } from "./config.js";
import { COMMANDS, formatUnixDate } from "./commands.js";

// Hides the plain page content while the terminal runs (see style.css).
document.documentElement.classList.add("terminal-active");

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
const fitAddon = new FitAddon();

// State of the line being typed.
let input = "";
const history = [];
// Position in `history` while browsing with the arrows; equal to history.length means the line being typed.
let historyPosition = 0;
// What was typed before browsing history started, restored when going back down past the newest entry.
let draft = "";
// True while a command is running (some wait for the browser); keyboard input is ignored meanwhile.
let isBusy = false;

const LOGOUT_PAUSE_MS = 1500;

// What commands can use; see the description at the top of commands.js.
const shell = {
  get columns() {
    return terminal.cols;
  },
  get rows() {
    return terminal.rows;
  },
  get history() {
    return [...history];
  },
  clear() {
    terminal.write(ANSI.clearScreenAndScrollback);
  },
  // Logs out and starts a new session, as after `exit` over SSH.
  async restart() {
    writeLines(`logout\nConnection to ${CONFIG.host} closed.`);
    await new Promise((resolve) => setTimeout(resolve, LOGOUT_PAUSE_MS));
    shell.clear();
    showBootMessages();
    showLoginMessage();
  },
};

// xterm.js needs "\r\n" to move to the start of the next line; "\n" alone only moves down.
function writeLines(text) {
  terminal.write(text.replace(/\n/g, "\r\n") + "\r\n");
}

function showPrompt() {
  terminal.write(PROMPT);
}

// Boot screen: the computer's banner, then an imaginary system. "OK" is green, as in systemd.
function showBootMessages() {
  const okLabel = `[  ${ANSI.green("OK")}  ]`;
  writeLines([
    ...CONFIG.boot.machineBanner,
    "",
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
    `Last login: ${formatUnixDate(new Date())} from 127.0.0.1`,
    "Type 'help' for available commands.",
  ].join("\n"));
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

async function runCommandLine(line) {
  const [name, ...args] = line.trim().split(/\s+/);
  if (!name) {
    return;
  }
  if (!Object.hasOwn(COMMANDS, name)) {
    writeLines(`bash: ${name}: command not found`);
    return;
  }
  const output = await COMMANDS[name].run(args, shell);
  if (output !== undefined) {
    writeLines(output);
  }
}

function startNewLine() {
  input = "";
  draft = "";
  historyPosition = history.length;
  showPrompt();
}

async function handleEnter() {
  terminal.write("\r\n");
  if (input.trim()) {
    history.push(input);
  }
  isBusy = true;
  try {
    await runCommandLine(input);
  } finally {
    isBusy = false;
    startNewLine();
  }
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
  if (isBusy) {
    return;
  }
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
    // A command started by Enter may still be running; the rest of a paste is dropped then.
    if (isBusy) return;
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
  terminal.loadAddon(new WebLinksAddon());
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
