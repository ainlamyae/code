/* Python for CodeMirror, with a color for each kind of word. The styles are
   CodeMirror's usual names; styles.css gives each its color:
     keyword  if, for, return, import    atom      def, class, and, not, None, self, 0x, f
     def      functions, built-ins       type      classes, int, list, ValueError
     variable-2  parameters, key= in a call        string-2  \n in a string
     regexp   r"...", except one that starts its line: that is a docstring */
const set = (words) => new Set(words.split(" "));
const KEYWORDS = set("as assert async await break continue del elif else except finally for from if import pass raise return try while with yield");
const ATOMS = set("and class def global in is lambda nonlocal not or None True False NotImplemented Ellipsis self cls");
const VALUES = set("None True False NotImplemented Ellipsis self cls");   // the atoms that can be called or indexed
const FUNCTIONS = set("__import__ abs aiter all any anext ascii bin breakpoint callable chr compile copyright credits delattr dir divmod enumerate eval exec exit filter format getattr globals hasattr hash help hex id input isinstance issubclass iter len license locals map max memoryview min next oct open ord pow print quit range reload repr reversed round setattr sorted sum vars zip");
const TYPES = set("bool bytearray bytes classmethod complex dict float frozenset int list object property set slice staticmethod str super tuple type "
  + "BaseException Exception GeneratorExit KeyboardInterrupt StopAsyncIteration StopIteration SystemExit Warning");
const ERROR_TYPE = /^(Arithmetic|Assertion|Attribute|BlockingIO|BrokenPipe|Buffer|ChildProcess|Connection(Aborted|Refused|Reset)?|EOF|Environment|FileExists|FileNotFound|FloatingPoint|IO|Import|Indentation|Index|Interrupted|IsADirectory|Key|Lookup|Memory|ModuleNotFound|Name|NotADirectory|NotImplemented|OS|Overflow|Permission|ProcessLookup|Recursion|Reference|Runtime|Syntax|System|Tab|Timeout|Type|UnboundLocal|Unicode(Decode|Encode|Translate)?|Value|Windows|ZeroDivision)Error$|^(Bytes|Deprecation|Future|Import|PendingDeprecation|Resource|Runtime|Syntax|Unicode|User)Warning$/;
const OLD_BUILTINS = set("basestring cmp execfile file intern long raw_input reduce unicode xrange");
const MAGIC_VARIABLE = /^__(all|annotations|bases|builtins|class|debug|dict|doc|file|match_args|members|metaclass|methods|module|mro|name|path|post_init|qualname|slots|spec|subclasses|version|weakref|wrapped)__$/;
const MAGIC_FUNCTION = /^__(abs|add|aenter|aexit|aiter|and|anext|await|bool|bytes|call|ceil|complex|contains|copy|deepcopy|del|delattr|delete|delitem|delslice|dir|div|divmod|enter|eq|exit|float|floor|floordiv|format|ge|get|getattr|getattribute|getitem|gt|hash|iadd|iand|ifloordiv|ilshift|imod|imul|index|init|int|invert|ior|ipow|irshift|isub|iter|itruediv|ixor|le|len|lshift|lt|missing|mod|mul|ne|neg|new|next|or|pos|pow|radd|rand|repr|reversed|rfloordiv|rmod|rmul|ror|round|rpow|rsub|rtruediv|rxor|set|setattr|setitem|str|sub|truediv|trunc|xor)__$/;
const CONSTANT = /^_*[A-Z][_\d]*[A-Z][A-Z\d]*(_\w*)?$/;
const PERCENT = /^%(\([\w\s]*\))?[-+#0 ]*(\d+|\*)?(\.(\d+|\*))?[hlL]?[diouxXeEfFgGcrsab%]/;
const BRACES = /^(\{\{|\}\}|\{\w*(\.[A-Za-z_]\w*|\[[^\]'"]+\])*(![rsa])?(:\w?[><=^]?[ +-]?#?(\d+,?)?(\.\d+)?[bcdeEfFgGnosxX%]?)?\})/;
const WORD = /^[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/;
const isType = (w) => TYPES.has(w) || ERROR_TYPE.test(w);
const builtin = (w) => isType(w) ? "type" : FUNCTIONS.has(w) ? "def" : null;
const magic = (w) => MAGIC_FUNCTION.test(w) ? "def" : MAGIC_VARIABLE.test(w) ? "variable-2" : null;

/* state.stack holds what is open, innermost last:
     "(" "[" "{"  with kind "def", "class" or "call" for a "(" after a name
     "lambda"     until its ":"
     "string"     then "field" for {…} in an f-string and "spec" for its part after ":"
   part: in def and lambda, "name" where a parameter's name stands, else "rest". */
const top = (s) => s.stack[s.stack.length - 1];
const isString = (e) => !!e && (e.type === "string" || e.type === "spec");

function closeString(s) {
  while (s.stack.length && s.stack.pop().type !== "string");
}

function inString(stream, s) {
  const e = top(s);
  if (e.type === "spec") {
    if (stream.eat("{")) { s.stack.push({ type: "field" }); return "atom"; }
    if (stream.eat("}")) { s.stack.pop(); s.stack.pop(); return "atom"; }
    if (stream.match(/^\.(?=\{)/)) return null;
    const outer = s.stack.findLast((x) => x.type === "string");
    if (stream.match(outer.quote)) { closeString(s); return "string"; }
    if (!stream.eatWhile(/[^{}'"]/)) stream.next();
    return "atom";
  }
  const plain = e.regexp ? "regexp" : "string";
  if (stream.match(e.quote)) {
    if (e.open) s.stack.pop();
    else e.open = true;
    s.prev = "name";
    return plain;
  }
  if (e.field) {
    if (stream.match("{{") || stream.match("}}")) return "string-2";
    if (stream.eat("{")) { s.stack.push({ type: "field" }); s.prev = ""; return "atom"; }
  }
  if (e.regexp) {
    if (stream.match(/^\(\?P<\w+>/, false)) { stream.next(); s.group = true; return "string"; }
    if (s.group) { s.group = false; stream.match(/^\?P<\w+>/); return "atom"; }
    if (stream.match(/^(\[\^?|\((\?(:|<?[=!]))?|\))/)) { if (stream.current()[0] === "[") e.set = true; return "string"; }
    if (stream.peek() === "]") { stream.next(); const was = e.set; e.set = false; return was ? "string" : plain; }
    if (!e.set && stream.match(/^([*+?]\??|\{\d*,?\d*\}\??)/)) return "string-2";
    if (!e.set && stream.eat("|")) return null;
    if (stream.match(/^\\[^\w\s]/)) return "string-2";
    if (stream.match(/^\\./)) return plain;
    stream.next();
    return plain;
  }
  if (stream.peek() === "\\") {
    if (stream.match(/^\\$/)) { e.goesOn = true; return "atom"; }
    if (!e.raw && stream.match(e.bytes ? /^\\(x[\da-fA-F]{2}|[0-7]{1,3}|[\\'"abfnrtv])/
      : /^\\(x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}|N\{[^}]*\}|[0-7]{1,3}|[\\'"abfnrtv])/)) return "string-2";
    stream.next(); stream.next();
    return plain;
  }
  // the places that "%d" % x and "{}".format(x) fill in
  if (!e.doc && !e.field && (stream.match(PERCENT) || (!e.bytes && stream.match(BRACES)))) return "atom";
  stream.next();
  while (!stream.eol() && !(e.doc ? /[\\'"]/ : /[\\'"{}%]/).test(stream.peek())) stream.next();
  return plain;
}

function startString(stream, s, first) {
  const m = stream.match(/^([rR][bBfF]?|[bBfF][rR]?|[uU])?('''|"""|'|")/, false);
  if (!m) return false;
  const prefix = m[1] || "", quote = m[2], raw = /r/i.test(prefix), field = /f/i.test(prefix), bytes = /b/i.test(prefix);
  const doc = first && !s.stack.length && /^[rR]?$/.test(prefix), regexp = prefix.includes("r") && !field && !doc;
  s.stack.push({ type: "string", quote, raw, field, bytes, regexp, doc });
  stream.match(prefix);
  return true;
}

function number(stream, s) {
  if (stream.match(/^0([xX](?=(_?[\da-fA-F])+(?![\w]))|[bB](?=(_?[01])+(?!\w))|[oO](?=(_?[0-7])+(?!\w)))/)) { s.rest = "number"; return "atom"; }
  if (stream.match(/^0(?=0*[1-9]\d*(?![\w.]))/)) { s.rest = "error"; return "number"; }
  const m = stream.match(/^(\d[\d_]*(\.(?!\.)[\d_]*)?|\.\d[\d_]*)([eE][+-]?\d[\d_]*)?/);
  if (stream.match(/^[jJlL](?!\w)/, false)) s.rest = "atom";
  else if (stream.match(/^\w+/) && !m[0].endsWith(".")) return "error";
  return "number";
}

function word(stream, s, first) {
  const w = stream.match(WORD)[0], prev = s.prev, e = top(s), after = s.after;
  s.prev = "name"; s.after = "";
  if (after === "def" || after === "class") {
    if (!stream.match(after === "def" ? /^\s*\(/ : /^\s*[(:]/, false)) return null;
    s.paren = after;
    return after === "class" || isType(w) ? "type" : "def";
  }
  const named = stream.match(/^\s*=(?!=)/, false);
  if (prev !== ".") {
    if (e && (e.kind === "def" || e.type === "lambda") && e.part === "name") return "variable-2";
    if (e && e.kind === "call" && named) return "variable-2";
    if (e && e.kind === "class" && named) return w === "metaclass" ? "type" : "variable-2";
    if ((w === "match" || w === "case") && first && stream.match(/^\s*([-+\w\d(\[{'":#]|$)/, false)) { s.prev = ""; return "keyword"; }
  }
  if (KEYWORDS.has(w) || ATOMS.has(w)) {
    if (prev === ".") return VALUES.has(w) ? (w === "self" || w === "cls" ? null : "atom") : "keyword";
    if (!VALUES.has(w)) s.prev = "";
    if (w === "for") s.forIn = true;
    if (w === "in" && s.forIn) { s.forIn = false; return "keyword"; }
    if (w === "def" || w === "class") s.after = w;
    if (w === "lambda") s.stack.push({ type: "lambda", part: "name" });
    if (w === "async" && stream.match(/^\s+def\b/, false)) return "atom";
    return KEYWORDS.has(w) ? "keyword" : "atom";
  }
  const known = magic(w) || (prev === "." ? null : builtin(w) || (OLD_BUILTINS.has(w) ? "variable-2" : null));
  if (known) return known;
  if (e && e.kind === "class" && !CONSTANT.test(w) && !stream.match(/^\s*\[/, false)) return "type";
  return null;
}

const CLOSES = { ")": "(", "]": "[", "}": "{" };
function sign(stream, s, first) {
  const c = stream.next(), prev = s.prev;
  let e = top(s);
  s.prev = ""; s.after = "";
  if (c === "@" && first) { s.decorator = true; return "def"; }
  if (c === "(" || c === "[" || c === "{") {
    const kind = c === "(" ? s.paren || (prev === "name" ? "call" : "") : "";
    s.stack.push({ type: c, kind, part: "name" });
    s.paren = "";
    return null;
  }
  if (c === "}" && e && e.type === "field") { s.stack.pop(); return "atom"; }
  if (CLOSES[c]) {
    while (e && e.type === "lambda") { s.stack.pop(); e = top(s); }
    if (e && e.type === CLOSES[c]) { s.stack.pop(); s.arrow = e.kind === "def"; }
    s.prev = "name";
    return null;
  }
  if (e && e.type === "field") {
    if ((c === ":" && stream.peek() !== "%") || (c === "!" && stream.match(/^[rsa](?=[:}])/))) {
      if (c === ":" || stream.eat(":")) s.stack.push({ type: "spec" });
      return "atom";
    }
    if (c === "=" && stream.match(/^\s*[}!:]/, false)) return "atom";
  }
  if (c === "-" && stream.eat(">")) { const ok = s.arrow; s.arrow = false; return ok ? null : "error"; }
  if (c === ".") { if (!stream.match("..")) s.prev = "."; return null; }
  if (c === "$" || c === "?" || c === "`") return "error";
  if (c === "!") return stream.eat("=") || stream.eol() ? null : "error";
  if (/[=<>:]/.test(c) && stream.eat("=")) return null;
  if (e && (e.kind === "def" || e.type === "lambda")) {
    if (c === ",") e.part = "name";
    else if (c === ":" && e.type === "lambda") s.stack.pop();
    else if (c === ":" || c === "=") e.part = "rest";
  }
  return null;
}

function token(stream, s) {
  const first = stream.sol() || s.first;
  if (stream.sol()) {
    // a string in single quotes ends with its line, unless the line ends in a backslash
    const i = s.stack.findIndex((e) => e.type === "string" && e.quote.length === 1);
    if (i >= 0) { if (s.stack[i].goesOn) s.stack[i].goesOn = false; else s.stack.length = i; }
    if (s.stack.every((e) => e.type === "lambda")) { s.stack = []; s.forIn = false; }
    Object.assign(s, { comment: false, decorator: false, rest: "", after: "", paren: "", prev: "", group: false });
    s.first = true;
  }
  if (s.comment) {
    if (stream.match(/^(TODO|FIXME|XXX|HACK|BUG|NOTE)\b/)) return "atom";
    if (!stream.eatWhile(/\w/)) stream.next();
    return "comment";
  }
  if (isString(top(s))) return inString(stream, s);
  if (s.rest) { const style = s.rest; s.rest = ""; stream.eatWhile(/\w/); return style; }
  if (stream.eatSpace()) { if (s.prev === ".") s.prev = "dot"; return null; }
  s.first = false;
  if (stream.eat("#")) { s.comment = true; return "comment"; }
  if (s.decorator) {
    const m = stream.match(WORD);
    if (m) return isType(m[0]) ? "type" : "def";
    if (stream.eat(".")) return "def";
    s.decorator = false; s.prev = "name";
  }
  const field = s.stack.findLast((e) => e.type === "field" || e.type === "string");
  if (field && field.type === "field") {   // the quote that ends an f-string ends an unfinished {… too
    const outer = s.stack.findLast((e) => e.type === "string");
    if (stream.match(outer.quote)) { closeString(s); return "string"; }
  }
  if (startString(stream, s, first)) return stream.current() ? "atom" : inString(stream, s);
  if (/\d/.test(stream.peek()) || stream.match(/^\.\d/, false)) { s.prev = "name"; return number(stream, s); }
  if (stream.match(WORD, false)) return word(stream, s, first);
  return sign(stream, s, first);
}

export function definePython(CodeMirror) {
  CodeMirror.defineMode("python", () => ({
    startState: () => ({ stack: [], first: true, prev: "", after: "", paren: "", rest: "", comment: false, decorator: false, forIn: false, arrow: false, group: false }),
    copyState: (s) => ({ ...s, stack: s.stack.map((e) => ({ ...e })) }),
    token,
  }));
}
/** Whether a line that starts in this state starts inside a string. */
export const startsInString = (s) => { const e = s && s.stack && top(s); return isString(e) && (e.quote || "").length === 3; };
