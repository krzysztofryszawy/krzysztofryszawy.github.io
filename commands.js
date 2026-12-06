// Virtual files and the command registry. To add a command, add one entry to COMMANDS.
//
// Each entry has:
//   description  text shown by `help`; commands without one are not listed there
//   run(args, shell)
//     args   words typed after the command name
//     shell  { columns, rows, history, clear(), restart() } provided by terminal.js
//     returns the output as a string with "\n" line breaks ("" prints an empty line),
//     undefined for no output, or a Promise of either for commands that wait for the browser

import { CONFIG } from "./config.js";
import {
  beep,
  copyToClipboard,
  describeBrowser,
  sharePage,
  speak,
  toggleFullscreen,
} from "./browser-features.js";

const SESSION_START = new Date();

// ---------- Virtual file system ----------

// Text of an element with whitespace from the HTML source collapsed.
function readText(element) {
  return element.textContent.replace(/\s+/g, " ").trim();
}

function readOwnerName() {
  return readText(document.querySelector("#content h1"));
}

function readLinkedInUrl() {
  return document.querySelector('#contact a[href*="linkedin.com"]').href;
}

// The first project in the Open source section, e.g. "https://www.npmjs.com/package/chomik".
function readProjectUrl() {
  return document.querySelector("#open-source li a").href;
}

// Drops "www." so the URL fits on narrow screens; the sites used here redirect to the www address.
function shortenUrl(url) {
  return url.replace("://www.", "://");
}

// Each contact item in index.html reads "Label: link", e.g. "LinkedIn: linkedin.com/in/...".
// The terminal shows the full URL, so the web-links addon makes it clickable.
function buildContactFile() {
  const contacts = [...document.querySelectorAll("#contact li")].map((item) => ({
    label: readText(item.firstChild).replace(/:$/, ""),
    url: item.querySelector("a").href,
  }));
  const labelWidth = Math.max(...contacts.map((contact) => contact.label.length));
  return contacts.map((contact) => `${contact.label.padEnd(labelWidth)}  ${contact.url}`).join("\n");
}

// Files in the virtual home directory, shown by `ls` and `cat`.
const FILES = {
  "contact.txt": buildContactFile(),
  ...CONFIG.extraFiles,
};

export const COMMANDS = {
  help: {
    description: "show this list",
    run: () => {
      const listed = Object.entries(COMMANDS).filter(([, command]) => command.description);
      const nameWidth = Math.max(...listed.map(([name]) => name.length));
      const lines = listed.map(([name, command]) => `  ${name.padEnd(nameWidth)}  ${command.description}`);
      return ["Available commands:", ...lines].join("\n");
    },
  },

  finger: {
    description: `who runs this page: finger ${CONFIG.owner.login}`,
    run: (args, shell) => fingerUser(args, shell.columns),
  },

  about: {
    description: "about me",
    run: (args, shell) => showOwnerAndCopyLinkedIn(shell.columns),
  },

  mailme: {
    description: "how to write to me",
    run: (args, shell) => showOwnerAndCopyLinkedIn(shell.columns),
  },

  copy: {
    description: "copy my LinkedIn URL",
    run: (args, shell) => showOwnerAndCopyLinkedIn(shell.columns),
  },

  contact: {
    description: "how to reach me",
    run: () => FILES["contact.txt"],
  },

  clear: {
    description: "clear the screen",
    run: (args, shell) => shell.clear(),
  },

  credits: {
    description: "software this page is built with",
    run: () => CREDITS,
  },

  exit: {
    description: "log out",
    run: (args, shell) => shell.restart(),
  },

  // Hidden extras: not listed by `help`.

  ls: {
    run: (args, shell) => listFiles(args, shell.columns),
  },

  cat: {
    // Without arguments the real cat waits for input; here it does nothing.
    run: (args) => (args.length > 0 ? args.map(printFile).join("\n") : undefined),
  },

  whoami: {
    run: () => CONFIG.user,
  },

  uname: {
    run: (args) => describeSystem(args),
  },

  date: {
    run: () => formatUnixDate(new Date(), { withTimeZone: true }),
  },

  uptime: {
    run: () => describeUptime(new Date()),
  },

  history: {
    run: (args, shell) => shell.history
      .map((line, index) => `${String(index + 1).padStart(5)}  ${line}`)
      .join("\n"),
  },

  echo: {
    run: (args) => args.join(" "),
  },

  sudo: {
    run: () => `${CONFIG.user} is not in the sudoers file. This incident will be reported.`,
  },

  rm: {
    run: (args) => removeFiles(args),
  },

  sysinfo: {
    run: (args, shell) => describeBrowser({ columns: shell.columns, rows: shell.rows }),
  },

  fullscreen: {
    run: () => toggleFullscreen(),
  },

  share: {
    run: () => sharePage(),
  },

  say: {
    run: (args) => speak(args),
  },

  beep: {
    run: () => beep(),
  },
};

// ---------- credits ----------

// Full license texts: vendor/xterm/LICENSE* and fonts/OFL.txt.
const CREDITS = [
  "xterm.js 6.0.0",
  "  The xterm.js authors, MIT License",
  "  https://xtermjs.org/",
  "",
  "IBM Plex Mono",
  "  IBM Corp., SIL Open Font License 1.1",
  "  https://github.com/IBM/plex",
].join("\n");

// ---------- finger ----------

// Without a name: the logged-in users. With the owner's login: the owner's profile.
function fingerUser(args, columns) {
  if (args.length === 0) {
    return [
      "Login     Tty      Login Time",
      `${CONFIG.user.padEnd(10)}tty1     ${formatListingDate(SESSION_START)}`,
    ].join("\n");
  }
  if (args[0] !== CONFIG.owner.login) {
    return `finger: ${args[0]}: no such user.`;
  }
  return showOwnerAndCopyLinkedIn(columns);
}

// The owner's profile in the format of `finger` (with its Project and Plan fields),
// followed by copying the LinkedIn URL.
async function showOwnerAndCopyLinkedIn(columns) {
  const linkedInUrl = readLinkedInUrl();
  const copyResult = await copyToClipboard(linkedInUrl, "LinkedIn URL");
  return [describeOwner(columns, linkedInUrl), "", copyResult].join("\n");
}

function describeOwner(columns, linkedInUrl) {
  const login = CONFIG.owner.login;
  const pairs = [
    [`Login: ${login}`, `Name: ${readOwnerName()}`],
    [`Directory: /home/${login}`, "Shell: /bin/bash"],
  ];
  // Real finger prints two fields per line; on narrow screens one per line reads better.
  const leftWidth = 32;
  const fitsTwoColumns = pairs.every(([, right]) => leftWidth + right.length <= columns);
  const fieldLines = fitsTwoColumns
    ? pairs.map(([left, right]) => left.padEnd(leftWidth) + right)
    : pairs.flat();

  return [
    ...fieldLines,
    `Last login ${formatListingDate(SESSION_START)} on tty1`,
    "Mail: not here. Find me on LinkedIn.",
    `Project: ${shortenUrl(readProjectUrl())}`,
    "Plan:",
    linkedInUrl,
  ].join("\n");
}

// ---------- Dates ----------

// Format used by `date` and the login message, e.g. "Sat Dec  5 23:45:12 2026"
// or, with the time zone, "Sat Dec  5 23:45:12 CET 2026".
export function formatUnixDate(date, { withTimeZone = false } = {}) {
  const weekday = date.toLocaleString("en-US", { weekday: "short" });
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = String(date.getDate()).padStart(2, " ");
  const timeZone = withTimeZone ? ` ${describeTimeZone(date)}` : "";
  return `${weekday} ${month} ${day} ${formatClock(date)}${timeZone} ${date.getFullYear()}`;
}

// Time of day, e.g. "23:45:12".
function formatClock(date) {
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

// Short time zone name, e.g. "CET", or "GMT+1" where the browser knows no abbreviation.
function describeTimeZone(date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(date);
  return parts.find((part) => part.type === "timeZoneName").value;
}

// Output in the style of `uptime`, counted from when the page was opened,
// e.g. " 23:45:12 up 5 min,  1 user,  load average: 0.00, 0.00, 0.00".
function describeUptime(now) {
  const totalMinutes = Math.floor((now - SESSION_START) / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const clock = hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}` : `${minutes} min`;
  const duration = days > 0 ? `${days} day${days === 1 ? "" : "s"}, ${clock}` : clock;
  return ` ${formatClock(now)} up ${duration},  1 user,  load average: 0.00, 0.00, 0.00`;
}

// ---------- File helpers ----------

function normalizeFileName(path) {
  return path.replace(/^(\.\/|~\/)/, "");
}

function fileExists(name) {
  return Object.hasOwn(FILES, name);
}

function printFile(path) {
  const name = normalizeFileName(path);
  if (name === "." || name === ".." || name === "~") {
    return `cat: ${path}: Is a directory`;
  }
  if (!fileExists(name)) {
    return `cat: ${path}: No such file or directory`;
  }
  return FILES[name];
}

// ---------- ls ----------

function listFiles(args, columns) {
  const options = { all: false, long: false };
  const operands = [];

  for (const arg of args) {
    if (arg.startsWith("--")) {
      return `ls: unrecognized option '${arg}'\nTry 'ls --help' for more information.`;
    }
    if (arg.startsWith("-") && arg.length > 1) {
      for (const letter of arg.slice(1)) {
        if (letter === "a") options.all = true;
        else if (letter === "l") options.long = true;
        else return `ls: invalid option -- '${letter}'\nTry 'ls --help' for more information.`;
      }
    } else {
      operands.push(arg);
    }
  }

  if (operands.length > 0) {
    return listOperands(operands, options);
  }

  const fileNames = Object.keys(FILES)
    .filter((name) => options.all || !name.startsWith("."))
    .sort();

  if (!options.long) {
    const names = options.all ? [".", "..", ...fileNames] : fileNames;
    const singleLine = names.join("  ");
    return singleLine.length <= columns ? singleLine : names.join("\n");
  }

  const entries = fileNames.map(fileEntry);
  if (options.all) {
    entries.unshift(directoryEntry(".", CONFIG.user), directoryEntry("..", "root"));
  }
  return [`total ${entries.length * 4}`, ...formatLongListing(entries)].join("\n");
}

function listOperands(operands, options) {
  const errors = [];
  const found = [];
  for (const operand of operands) {
    const name = normalizeFileName(operand);
    if (fileExists(name)) {
      found.push(name);
    } else {
      errors.push(`ls: cannot access '${operand}': No such file or directory`);
    }
  }
  const listing = options.long ? formatLongListing(found.map(fileEntry)) : found;
  return [...errors, ...listing].join("\n");
}

function fileEntry(name) {
  const isHidden = name.startsWith(".");
  return {
    permissions: isHidden ? "-rw-------" : "-rw-r--r--",
    links: 1,
    owner: CONFIG.user,
    group: CONFIG.user,
    // Files end with a newline, as text files on UNIX do.
    size: new TextEncoder().encode(FILES[name]).length + 1,
    name,
  };
}

function directoryEntry(name, owner) {
  return { permissions: "drwxr-xr-x", links: 2, owner, group: owner, size: 4096, name };
}

function formatLongListing(entries) {
  const ownerWidth = Math.max(...entries.map((entry) => entry.owner.length));
  const groupWidth = Math.max(...entries.map((entry) => entry.group.length));
  const sizeWidth = Math.max(...entries.map((entry) => String(entry.size).length));
  const date = formatListingDate(SESSION_START);
  return entries.map((entry) => [
    entry.permissions,
    entry.links,
    entry.owner.padEnd(ownerWidth),
    entry.group.padEnd(groupWidth),
    String(entry.size).padStart(sizeWidth),
    date,
    entry.name,
  ].join(" "));
}

// Format used by `ls -l` for recent files, e.g. "Dec  5 23:45".
function formatListingDate(date) {
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = String(date.getDate()).padStart(2, " ");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month} ${day} ${hours}:${minutes}`;
}

// ---------- uname ----------

function describeSystem(args) {
  const fieldsByLetter = {
    s: CONFIG.system.kernelName,
    n: CONFIG.host,
    r: CONFIG.system.kernelRelease,
    v: CONFIG.system.kernelVersion,
    m: CONFIG.system.machine,
    o: CONFIG.system.operatingSystem,
  };
  const outputOrder = Object.keys(fieldsByLetter);
  const selected = new Set();

  for (const arg of args) {
    if (!arg.startsWith("-") || arg.length === 1) {
      return `uname: extra operand '${arg}'\nTry 'uname --help' for more information.`;
    }
    for (const letter of arg.slice(1)) {
      if (letter === "a") outputOrder.forEach((key) => selected.add(key));
      else if (letter in fieldsByLetter) selected.add(letter);
      else return `uname: invalid option -- '${letter}'\nTry 'uname --help' for more information.`;
    }
  }

  if (selected.size === 0) {
    selected.add("s");
  }
  return outputOrder.filter((key) => selected.has(key)).map((key) => fieldsByLetter[key]).join(" ");
}

// ---------- rm ----------

function removeFiles(args) {
  const flags = args.filter((arg) => arg.startsWith("-"));
  const paths = args.filter((arg) => !arg.startsWith("-"));
  const isRecursive = flags.some((flag) => /r/i.test(flag));

  if (paths.length === 0) {
    return "rm: missing operand\nTry 'rm --help' for more information.";
  }
  if (isRecursive && paths.includes("/")) {
    return "rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe";
  }
  return paths.map((path) => {
    const name = normalizeFileName(path);
    return fileExists(name)
      ? `rm: cannot remove '${path}': Permission denied`
      : `rm: cannot remove '${path}': No such file or directory`;
  }).join("\n");
}
