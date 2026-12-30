/* What the keys do in the code editor: brackets and quotes close themselves,
   Backspace in the indentation goes back to the previous level, Enter and Tab find the right one.
   With several cursors at once the keys do CodeMirror's usual thing. */
import { startsInString } from "./python-mode.js";

const UNIT = 4;
const PAIRS = { "(": ")", "[": "]", "{": "}", "'": "'", '"': '"', "`": "`" };
const BLOCK = /^\s*(?:def|class|for|if|elif|else|while|try|with|finally|except|async|match|case).*?:\s*$/;
const Pos = (line, ch) => window.CodeMirror.Pos(line, ch);
const Pass = () => window.CodeMirror.Pass;
const spaces = (n) => " ".repeat(Math.max(0, n));
const indentOf = (text) => text.match(/^\s*/)[0];
const width = (text, tab = UNIT) => [...text].reduce((n, c) => c === "\t" ? n + tab - n % tab : n + 1, 0);
const nextStop = (col) => col - col % UNIT + UNIT;
const previousStop = (col) => col > 0 ? col - 1 - (col - 1) % UNIT : 0;
const one = (cm) => cm.listSelections().length === 1 && !cm.getOption("readOnly");

/* ---------- pairs ---------- */
// The pairs the editor closed itself, each marked from its opening to its closing sign. Only these
// are typed over and deleted together, and only until the cursor leaves them.
const closed = new WeakMap();
const marks = (cm) => closed.get(cm) || [];
const markAt = (cm, line, from, to) => marks(cm).find((m) => {
  const r = m.find();
  return r && r.to.line === line && r.to.ch === to && (from === null || (r.from.line === line && r.from.ch === from));
});
const before = (a, b) => window.CodeMirror.cmpPos(a, b) < 0;
function forgetLeftPairs(cm) {
  const from = cm.getCursor("from"), to = cm.getCursor("to");
  closed.set(cm, marks(cm).filter((m) => {
    const r = m.find(), inside = r && before(r.from, from) && before(to, r.to);
    if (!inside) m.clear();
    return inside;
  }));
}

function inStringOrComment(cm, at) {
  if (at.ch === 0) return at.line > 0 && startsInString(cm.getStateAfter(at.line - 1, true));
  return /\b(string|string-2|regexp|comment)\b/.test(cm.getTokenTypeAt(at) || "");
}

function typed(cm, c) {
  if (!one(cm)) return Pass();
  const from = cm.getCursor("from"), to = cm.getCursor("to"), text = cm.getLine(from.line);
  const next = text.charAt(from.ch), prev = text.charAt(from.ch - 1), quote = PAIRS[c] === c;
  if (cm.somethingSelected()) {          // put the signs around what is selected
    const picked = cm.getSelection();
    if (!PAIRS[c] || !picked.trim() || (quote && /^['"`]$/.test(picked))) return Pass();
    cm.replaceSelection(c + picked + PAIRS[c], "around", "+input");
    const end = to.line === from.line ? to.ch + 1 : to.ch;
    cm.setSelection(Pos(from.line, from.ch + 1), Pos(to.line, end));
    return;
  }
  if (next === c && (!quote || prev !== "\\") && Object.values(PAIRS).includes(c)) {
    const m = markAt(cm, from.line, null, from.ch + 1);
    if (m) { m.clear(); cm.setCursor(Pos(from.line, from.ch + 1)); return; }
  }
  if (!PAIRS[c]) return Pass();
  if (next && !(quote ? ";:.,=}])> \t" : ";:.,=}])> \t'\"`").includes(next)) return Pass();
  if (quote) {
    const prefix = c !== "`" && /[rRuUfFbB]$/.test(text.slice(0, from.ch));
    if (/[\w\u0080-\uffff]/.test(prev) && !prefix) return Pass();
    if (inStringOrComment(cm, from)) return Pass();
  }
  cm.operation(() => {
    cm.replaceRange(c + PAIRS[c], from, from, "+input");
    cm.setCursor(Pos(from.line, from.ch + 1));
    closed.set(cm, [...marks(cm), cm.markText(from, Pos(from.line, from.ch + 2), { clearWhenEmpty: false })]);
  });
}

/* ---------- indentation ---------- */
function backspace(cm) {
  if (!one(cm) || cm.somethingSelected()) return Pass();
  const at = cm.getCursor(), left = cm.getLine(at.line).slice(0, at.ch);
  if (markAt(cm, at.line, at.ch - 1, at.ch + 1)) {
    cm.replaceRange("", Pos(at.line, at.ch - 1), Pos(at.line, at.ch + 1), "+delete");
    return;
  }
  if (!left || left.trim()) return Pass();
  const goal = previousStop(width(left));
  let ch = left.length;
  while (ch > 0 && width(left.slice(0, ch)) > goal) ch--;
  cm.replaceRange(spaces(goal - width(left.slice(0, ch))), Pos(at.line, ch), at, "+delete");
}

const opens = (cm, line, left) => {      // the line's code before the cursor ends in an open bracket
  const m = left.match(/([([{])\s*$/);
  return m && !/string|regexp|comment/.test(cm.getTokenTypeAt(Pos(line, m.index + 1)) || "") ? m[1] : "";
};
const fresh = new WeakMap();   // the line whose indentation Enter wrote; it is removed if nothing follows it
function enter(cm) {
  if (!one(cm)) return Pass();
  const from = cm.getCursor("from"), to = cm.getCursor("to");
  const left = cm.getLine(from.line).slice(0, from.ch), right = cm.getLine(to.line).slice(to.ch);
  const indent = indentOf(left), bracket = opens(cm, from.line, left);
  const deeper = bracket || BLOCK.test(left) ? spaces(nextStop(width(indent))) : indent;
  const apart = bracket && right.trimStart().startsWith(PAIRS[bracket]);   // (|) opens onto three lines
  const blank = !cm.somethingSelected() && !left.trim() && !right.trim() && fresh.get(cm) === cm.getLineHandle(from.line);
  cm.operation(() => {
    cm.replaceRange("\n" + deeper + (apart ? "\n" + indent : ""), blank ? Pos(from.line, 0) : from, to, "+input");
    cm.setCursor(Pos(from.line + 1, deeper.length));
    fresh.set(cm, cm.getLineHandle(from.line + 1));
    cm.scrollIntoView(null);
  });
}

function shiftLines(cm, stop) {
  cm.operation(() => {
    const moved = cm.listSelections().map((r) => {
      const from = r.from(), to = r.to(), last = to.line > from.line && to.ch === 0 ? to.line - 1 : to.line, by = {};
      for (let i = from.line; i <= last; i++) {
        const text = cm.getLine(i), old = indentOf(text);
        if (stop === nextStop && !text.trim()) continue;
        const now = spaces(stop(width(old)));
        if (now === old) continue;
        cm.replaceRange(now, Pos(i, 0), Pos(i, old.length), "+input");
        by[i] = now.length - old.length;
      }
      const shift = (p) => Pos(p.line, p.ch && Math.max(0, p.ch + (by[p.line] || 0)));
      return { anchor: shift(r.anchor), head: shift(r.head) };
    });
    cm.setSelections(moved);
  });
}

function levelFor(cm, line) {            // the indentation a new line here would get
  let i = line - 1;
  while (i >= 0 && !cm.getLine(i).trim()) i--;
  if (i < 0) return 0;
  const text = cm.getLine(i), col = width(indentOf(text));
  return opens(cm, i, text) || BLOCK.test(text) ? nextStop(col) : col;
}

function tab(cm) {
  if (!one(cm)) return cm.somethingSelected() ? shiftLines(cm, nextStop) : cm.replaceSelection(spaces(UNIT), "end");
  const from = cm.getCursor("from"), to = cm.getCursor("to"), text = cm.getLine(from.line);
  const whole = from.ch === 0 && to.ch === text.length;
  if (cm.somethingSelected() && (from.line !== to.line || whole)) return shiftLines(cm, nextStop);
  const good = text.trim() || cm.somethingSelected() ? 0 : levelFor(cm, from.line);
  if (width(text) < good) { cm.replaceRange(spaces(good), Pos(from.line, 0), Pos(from.line, text.length), "+input"); return; }
  const col = width(text.slice(0, from.ch));
  cm.replaceSelection(spaces(nextStop(col) - col), "end", "+input");
}

export function typingKeys() {
  const keys = { Backspace: backspace, "Shift-Backspace": backspace, Enter: enter, Tab: tab, "Shift-Tab": (cm) => shiftLines(cm, previousStop) };
  for (const c of new Set([...Object.keys(PAIRS), ...Object.values(PAIRS)])) keys[`'${c}'`] = (cm) => typed(cm, c);
  return keys;
}

/* ---------- the bracket at the cursor and its partner ---------- */
const brackets = new WeakMap();
function partner(cm, line, ch) {
  const c = cm.getLine(line).charAt(ch), open = "([{".includes(c), step = open ? 1 : -1;
  const same = open ? "([{" : ")]}", other = open ? ")]}" : "([{";
  const code = (l) => {                  // the line with strings and comments blanked out
    let out = "";
    for (const t of cm.getLineTokens(l)) out += /string|regexp|comment/.test(t.type || "") ? " ".repeat(t.string.length) : t.string;
    return out;
  };
  let text = code(line), depth = 0;
  if (text.charAt(ch) !== c) return null;
  for (let l = line, i = ch; l >= 0 && l < cm.lineCount();) {
    for (; i >= 0 && i < text.length; i += step) {
      if (same.includes(text[i])) depth++;
      else if (other.includes(text[i]) && !--depth) return "()[]{}".includes(open ? c + text[i] : text[i] + c) ? { line: l, ch: i } : null;
    }
    l += step;
    if (l < 0 || l >= cm.lineCount()) break;
    text = code(l); i = open ? 0 : text.length - 1;
  }
  return null;
}
function showBrackets(cm) {
  (brackets.get(cm) || []).forEach((m) => m.clear());
  brackets.set(cm, []);
  if (!one(cm) || cm.somethingSelected()) return;
  const { line, ch } = cm.getCursor(), text = cm.getLine(line);
  for (const at of [ch - 1, ch]) {
    if (at < 0 || !/[()[\]{}]/.test(text.charAt(at))) continue;
    const other = partner(cm, line, at);
    if (!other) continue;
    brackets.set(cm, [{ line, ch: at }, other].map((p) => cm.markText(Pos(p.line, p.ch), Pos(p.line, p.ch + 1), { className: "bracket-match" })));
    return;
  }
}

/* ---------- every other place of the word at the cursor ---------- */
// As LeetCode: the word the cursor touches, or that holds the whole selection, is marked wherever
// it stands as a whole word in the same case, comments and strings too. An edit clears the marks
// until the cursor next moves.
const WORD = /-?\d*\.\d\w*|[^`~!@#$%^&*()\-=+[{\]}\\|;:'",.<>/?\s]+/g;
const EDGE = /^$|[`~!@#$%^&*()\-=+[{\]}\\|;:'",.<>/?\s]/;
const WORD_DELAY_MS = 70;
const words = new WeakMap();             // { marks, timer, edited }
function wordAtCursor(cm) {
  const from = cm.getCursor("from"), to = cm.getCursor("to");
  if (from.line !== to.line) return "";
  const hit = [...cm.getLine(from.line).matchAll(WORD)].find((m) => m.index <= from.ch && m.index + m[0].length >= to.ch);
  return hit ? hit[0] : "";
}
function clearWords(cm) {
  const w = words.get(cm);
  clearTimeout(w.timer);
  if (w.marks.length) cm.operation(() => w.marks.splice(0).forEach((m) => m.clear()));
}
function markWords(cm) {
  clearWords(cm);
  const word = wordAtCursor(cm), { marks } = words.get(cm);
  if (!word || !cm.hasFocus()) return;
  cm.operation(() => cm.eachLine((handle) => {
    const { text } = handle;
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
      const end = at + word.length;
      if (!(EDGE.test(text.charAt(at - 1)) || EDGE.test(word[0])) || !EDGE.test(text.charAt(end))) continue;
      const line = cm.getLineNumber(handle);
      marks.push(cm.markText(Pos(line, at), Pos(line, end), { className: "word-match" }));
    }
  }));
}
function showWords(cm) {
  const w = words.get(cm);
  if (w.edited || !wordAtCursor(cm)) return clearWords(cm);
  clearTimeout(w.timer);
  w.timer = setTimeout(() => markWords(cm), WORD_DELAY_MS);
}

/* ---------- the current line's number ---------- */
const current = new WeakMap();
function showLine(cm) {
  const line = cm.getLineHandle(cm.getCursor().line), old = current.get(cm);
  if (old === line) return;
  if (old) cm.removeLineClass(old, "gutter", "current-line");
  cm.addLineClass(line, "gutter", "current-line");
  current.set(cm, line);
}

/* A long line goes on in the next row at its own indentation. */
function hangLine(cm, line, el) {
  const px = width(indentOf(line.text), cm.getOption("tabSize")) * cm.defaultCharWidth();
  if (px) { el.style.paddingLeft = px + "px"; el.style.textIndent = -px + "px"; }
}

export function setUpTyping(cm) {
  words.set(cm, { marks: [], timer: 0, edited: false });
  const follow = () => { forgetLeftPairs(cm); cm.operation(() => { showBrackets(cm); showLine(cm); }); showWords(cm); };
  // "change" comes before the edit's own cursorActivity, "changes" after it
  cm.on("change", () => { words.get(cm).edited = true; clearWords(cm); });
  cm.on("changes", () => { words.get(cm).edited = false; });
  cm.on("focus", () => showWords(cm));
  cm.on("blur", () => clearWords(cm));
  cm.on("cursorActivity", follow);
  cm.on("renderLine", hangLine);
  follow();
  cm.refresh();
}
