// Commands that use features of the visitor's browser.
// Everything runs locally; nothing is sent anywhere.
// Each function returns what a command's run() returns (see commands.js):
// text to print, undefined for no output, or a Promise of either.

function findEmailAddress() {
  const mailLink = document.querySelector('#contact a[href^="mailto:"]');
  return mailLink ? mailLink.href.slice("mailto:".length) : null;
}

// mailme: opens the visitor's mail client with the address filled in.
function openMailClient() {
  const address = findEmailAddress();
  if (!address) {
    return "mailme: no e-mail address on this page";
  }
  window.location.href = `mailto:${address}`;
  return `Opening your mail client...\nIf nothing happens, write to ${address}`;
}

// copy email: puts the e-mail address on the clipboard.
async function copyToClipboard(args) {
  if (args[0] !== "email" || args.length !== 1) {
    return "usage: copy email";
  }
  const address = findEmailAddress();
  if (!address) {
    return "copy: no e-mail address on this page";
  }
  try {
    await navigator.clipboard.writeText(address);
    return `Copied ${address} to the clipboard.`;
  } catch {
    return "copy: the clipboard is not available in this browser";
  }
}

// share: opens the system share sheet (mostly on phones).
async function sharePage() {
  if (!navigator.share) {
    return "share: not supported by this browser";
  }
  try {
    await navigator.share({ title: document.title, url: window.location.href });
    return undefined;
  } catch (error) {
    // AbortError means the visitor closed the share sheet, which is not an error.
    return error.name === "AbortError" ? undefined : "share: could not open the share sheet";
  }
}

// fullscreen: toggles full screen mode; Esc also leaves it.
async function toggleFullscreen() {
  if (!document.fullscreenEnabled) {
    return "fullscreen: not supported by this browser";
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return undefined;
    }
    await document.documentElement.requestFullscreen();
    return "Press Esc or type 'fullscreen' again to leave full screen.";
  } catch {
    return "fullscreen: request was denied by the browser";
  }
}

// Browser name and version, e.g. "Chrome 131". User-Agent Client Hints exist only in Chromium browsers.
function describeBrowserName() {
  const brands = navigator.userAgentData?.brands ?? [];
  const realBrand = brands.find((brand) => !/not.a.brand|chromium/i.test(brand.brand))
    ?? brands.find((brand) => /chromium/i.test(brand.brand));
  return realBrand ? `${realBrand.brand} ${realBrand.version}` : navigator.userAgent;
}

// sysinfo: what the browser tells every website about this device.
function describeBrowser(terminalSize) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const rows = [
    ["Browser", describeBrowserName()],
    ["Platform", navigator.userAgentData?.platform || navigator.platform || "unknown"],
    ["Screen", `${screen.width}x${screen.height} @ ${window.devicePixelRatio}x`],
    ["Window", `${window.innerWidth}x${window.innerHeight}`],
    ["Terminal", `${terminalSize.columns} columns x ${terminalSize.rows} rows`],
    ["CPU cores", String(navigator.hardwareConcurrency ?? "unknown")],
    ["Language", navigator.language],
    ["Time zone", Intl.DateTimeFormat().resolvedOptions().timeZone],
    ["Theme", prefersDark ? "dark" : "light"],
  ];
  const labelWidth = Math.max(...rows.map(([label]) => label.length));
  return [
    ...rows.map(([label, value]) => `${`${label}:`.padEnd(labelWidth + 1)} ${value}`),
    "",
    "Read locally from your browser. Nothing is sent anywhere.",
  ].join("\n");
}

// say: reads the text aloud with the browser's speech synthesis.
function speak(args) {
  if (args.length === 0) {
    return "usage: say <text>";
  }
  if (!window.speechSynthesis) {
    return "say: speech is not supported by this browser";
  }
  const utterance = new SpeechSynthesisUtterance(args.join(" "));
  utterance.lang = "en-US";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return undefined;
}

// beep: a short tone, like the terminal bell.
function beep() {
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContextClass) {
    return "beep: audio is not supported by this browser";
  }
  const audio = new AudioContextClass();
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  oscillator.frequency.value = 880;
  volume.gain.value = 0.1;
  oscillator.connect(volume).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.15);
  oscillator.onended = () => audio.close();
  return undefined;
}
