import json
import time


def append(stash, key, entry):
    with stash.lock:
        timeline = stash.take(key) or []
        timeline.append(entry)
        stash.put(key, timeline)


def read(stash, key, consume=False):
    with stash.lock:
        timeline = stash.take(key) or []
        if not consume:
            stash.put(key, timeline)
    return timeline


def main(request, response):
    """Records a timeline of a request's journey in the stash under `key`.

    For each request it receives, this reads the whole request body and records
    the method and body length. It then holds the response until "upload
    loadend" has been recorded (by the page requesting this resource with
    `loadend`) or `hold` seconds have passed, and records the status it responds
    with. With `redirect_status`, it responds with that status, redirecting to
    itself with the same key.

    Requesting this resource with `read` returns the timeline as JSON.
    """
    response.headers.set(b"Cache-Control", b"no-store")
    stash = request.server.stash
    key = request.GET.first(b"key")

    if b"loadend" in request.GET:
        append(stash, key, "upload loadend")
        return [(b"Content-Type", b"text/plain")], b"recorded"

    if b"read" in request.GET:
        return [(b"Content-Type", b"application/json")], json.dumps(read(stash, key, consume=True))

    # Read the entire request body before holding, so that from the network's
    # point of view the request body has been fully transmitted.
    body = request.body
    append(stash, key, f"{request.method} {len(body)}")

    deadline = time.time() + float(request.GET.first(b"hold", b"2"))
    while time.time() < deadline and "upload loadend" not in read(stash, key):
        time.sleep(0.05)

    redirect_status = request.GET.first(b"redirect_status", None)
    status = int(redirect_status) if redirect_status is not None else 200
    append(stash, key, str(status))

    response.status = status
    response.headers.set(b"Content-Type", b"text/plain")
    if redirect_status is not None:
        response.headers.set(b"Location", b"upload-hold.py?key=" + key)
        return b""
    return b"done"
