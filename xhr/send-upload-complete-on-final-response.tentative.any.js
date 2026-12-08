// META: title=XMLHttpRequest: the upload is complete once the final response arrives
// META: script=/common/utils.js
// META: timeout=long

// See https://github.com/whatwg/xhr/issues/242.
//
// resources/upload-hold.py records a timeline: the method and body length of
// each request it receives and the status of each response it sends. Before
// responding, it holds the response until upload's loadend listener has been
// recorded in the timeline or a timeout passes. Where "upload loadend" ends up
// in the timeline therefore shows which responses the upload was considered
// complete before.

const body = "Test Message".repeat(1000);

function holdUrl(key, params = "") {
  return `resources/upload-hold.py?key=${key}${params}`;
}

function uploadTimeline(params = "") {
  const key = token();
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    let recorded = Promise.resolve();
    xhr.upload.onloadend = () => {
      recorded = recorded.then(() => fetch(holdUrl(key, "&loadend")));
    };
    xhr.onloadend = async () => {
      await recorded;
      const timeline = await (await fetch(holdUrl(key, "&read"))).json();
      resolve({ status: xhr.status, timeline });
    };
    xhr.open("POST", holdUrl(key, params));
    xhr.send(body);
  });
}

promise_test(async () => {
  const { status, timeline } = await uploadTimeline();
  assert_equals(status, 200);
  assert_array_equals(timeline, [`POST ${body.length}`, "200", "upload loadend"]);
}, "upload loadend waits for the response, not the end of the request body");

for (const [redirectStatus, redirectedRequest] of [[303, "GET 0"], [307, `POST ${body.length}`]]) {
  promise_test(async () => {
    const { status, timeline } = await uploadTimeline(`&redirect_status=${redirectStatus}`);
    assert_equals(status, 200);
    assert_array_equals(timeline, [
      `POST ${body.length}`, String(redirectStatus), redirectedRequest, "200", "upload loadend",
    ]);
  }, `upload loadend waits for the final response after a ${redirectStatus} redirect`);
}
