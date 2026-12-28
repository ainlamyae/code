/* Starts the app. The modules are in four folders:
     core/    what every page needs: helpers, shared state, the data lists, addresses, full screen
     coding/  the coding page: problem, editor, running, results, menus, timer, panes, marker board
     google/  signing in, the solves in the Ledger spreadsheet, working offline
     modes/   the pages before it: mode dial, assessment (rules, wheel), practice (roadmap, lists)
   A module imports what it uses; coding/ never imports from modes/ or google/, nor core/ from any. */
import { startWorker } from "./coding/runner.js";
import { listChallenges, loadPractice } from "./core/catalog.js";
import { render } from "./core/router.js";
import { $ } from "./core/utils.js";
import { APP_VERSION } from "./core/version.js";
import { initAccount } from "./google/account.js";
import "./modes/assessment.js";
import "./modes/home.js";
import "./modes/license.js";
import { drawPractice } from "./modes/practice.js";

// The manifest comes first, so an address naming a category or problem can be shown. If it does
// not load, the dial and the assessment still work, and practice has no categories.
$("footer-version").textContent = "v" + APP_VERSION;
startWorker();
loadPractice().catch((e) => console.error(e)).then(() => { drawPractice(); render(); initAccount(); });
listChallenges().catch(() => {});   // warm the cache for the wheel
