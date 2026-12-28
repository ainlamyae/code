/* Put before the page's scripts by tests/browser.mjs: Google's sign-in, Sheets and Drive as the page
   uses them, so the tests never reach Google. The "spreadsheet" is in localStorage. */
(() => {
  if (window.top !== window) return;
  const KEY = "test-sheet";
  const read = () => JSON.parse(localStorage.getItem(KEY));
  const write = (rows) => localStorage.setItem(KEY, JSON.stringify(rows));
  const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
  if (!localStorage.getItem(KEY)) write([
    // as an older sheet can have it: a moved column, an extra one and an old header
    ["Problem", "Date", "Category", "Difficulty", "LeetCode", "NeetCode Page", "YouTube Video", "Video Minutes", "Mine", "Notes"],
    ["Two Sum", day(70), "Arrays & Hashing", "Easy", "https://leetcode.com/problems/two-sum/", "", "", 8, "x", "hash map"],
    ["Two Sum II Input Array Is Sorted", day(3), "Two Pointers", "Medium", "", "", "", 10, "", ""],
    ["Two Sum", day(0), "Arrays & Hashing", "Easy", "https://leetcode.com/problems/two-sum/", "", "", 9, "", "again"],
    ["Not a listed problem", day(1), "", "", "", "", "", "", "", ""],
  ]);
  window.testCalls = [];
  if (!localStorage.getItem("test-no-google")) window.google = { accounts: { oauth2: {
    initTokenClient: ({ callback }) => ({ requestAccessToken: (p) => { testCalls.push("signIn " + p.prompt); setTimeout(() => callback({ access_token: "test", expires_in: 3600 })); } }),
    revoke: () => testCalls.push("revoke"),
  } } };
  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    if (!/googleapis\.com$/.test(url.hostname)) return real(input, init);
    if (localStorage.getItem("test-no-google")) throw new TypeError("Failed to fetch");
    const json = (data) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
    const path = decodeURIComponent(url.pathname), body = init.body ? JSON.parse(init.body) : null;
    testCalls.push((init.method || "GET") + " " + path);
    if (path.endsWith("/userinfo")) return json({ name: "Test Person", email: "test@example.com" });
    if (url.hostname === "www.googleapis.com") return json({ name: "Ledger" });
    const rows = read();
    const put = (range, values) => {
      const [, letters, row] = /!([A-Z]+)(\d+)/.exec(range), col = letters.charCodeAt(0) - 65;
      values.forEach((r, i) => { const to = (rows[row - 1 + i] ??= []); r.forEach((v, j) => { while (to.length < col + j) to.push(""); to[col + j] = v; }); });
    };
    if (path.endsWith(":append")) {
      const range = /values\/(.+):append$/.exec(path)[1];
      put(range, body.values); write(rows);
      return json({ updates: { updatedRange: range } });
    }
    if (path.endsWith("/values:batchUpdate")) { body.data.forEach((d) => put(d.range, d.values)); write(rows); return json({}); }
    if (path.endsWith(":batchUpdate")) {
      for (const { deleteDimension: d } of body.requests) if (d) rows.splice(d.range.startIndex, d.range.endIndex - d.range.startIndex);
      write(rows); return json({ replies: [{}] });
    }
    if (path.includes("/values/")) {
      const from = Number(/![A-Z]+(\d+)/.exec(path)[1]);
      return json({ range: `LeetCode!A${from}:ZZ`, values: rows.slice(from - 1) });
    }
    return json({ sheets: [{ properties: { title: "LeetCode", sheetId: 7 } }] });
  };
})();
