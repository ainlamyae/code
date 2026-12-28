/* What the Google features need: the client, the template and the addresses. */
export const CONFIG = {
  CLIENT_ID: '595319886726-ru931qdehli1ki94lrqshdi3o9art3qo.apps.googleusercontent.com',
  // Drive ID of the template each new user copies; link-shared, not a secret.
  TEMPLATE_SPREADSHEET_ID: '1PW5VxnnyXekvudOam9bXv7onFhThC273',
  // Cloud Console API key for the Picker (not CLIENT_ID). Not a secret:
  // restrict it to the Picker API and your origins.
  PICKER_API_KEY: 'AIzaSyAS2ru2zPxVdr-dfM-5c5YkyYeMLsioA1c',
  // The app roots that are Authorized redirect URIs on the OAuth client. Sign-in on a phone and the
  // silent renewal leave for Google and come back there. An address
  // is added on the client first, then here (docs/V-MODEL.md, Deployment).
  REDIRECT_URIS: ['https://ainlamyae.github.io/code/', 'http://localhost:8000/'],
  SHEETS: { LEETCODE: 'LeetCode' },
};
