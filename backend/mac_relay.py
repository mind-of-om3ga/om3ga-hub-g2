#!/usr/bin/env python3
import base64
import json
import os
import re
import subprocess
import time
import urllib.request

def _load_dotenv() -> None:
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k:
                    os.environ.setdefault(k, v)
    except Exception:
        pass


_load_dotenv()
MAC_SSH = os.environ.get("MAC_SSH", "").strip()
API_BASE = os.environ.get("API_BASE", "http://127.0.0.1:8787/api")
CONFIG_PATH = os.path.expanduser("~/.cc-g2/config.json")
CONTACTS_CACHE_PATH = os.path.expanduser("~/.cc-g2/contacts.json")
STATE_PATH = os.path.expanduser("~/.cc-g2/mac-relay-state.json")
APPLE_EPOCH_OFFSET = 978307200

SSH_OPTS = [
    "ssh",
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=5",
    "-o", "ControlMaster=auto",
    "-o", "ControlPath=/tmp/om3ga-mac-relay-%r@%h:%p",
    "-o", "ControlPersist=600",
    "-o", "ServerAliveInterval=15",
    "-o", "ServerAliveCountMax=3",
    MAC_SSH,
]


def log(msg: str) -> None:
    print(f"[mac-relay] {msg}", flush=True)


def load_token() -> str:
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)["token"]


def api_req(method: str, path: str, payload=None):
    token = load_token()
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        f"{API_BASE}{path}",
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw else {}


def run_mac(zsh_script: str, timeout: int = 25) -> str:
    res = subprocess.run(
        SSH_OPTS + ["/bin/zsh", "-s"],
        input=zsh_script,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or f"ssh exited {res.returncode}")
    return res.stdout


def is_group_guid(raw: str) -> bool:
    v = (raw or "").strip()
    return bool(v and (";+;" in v or re.match(r"^chat\d+", v, flags=re.I)))


def norm10(raw: str) -> str:
    v = (raw or "").strip()
    if not v or ";" in v or "@" in v or is_group_guid(v):
        return ""
    cleaned = re.sub(r"(?:ext\.?|x|;|,).*$", "", v, flags=re.I)
    digits = re.sub(r"\D+", "", cleaned)
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return digits if len(digits) == 10 else ""


def decode_attributed_body(hex_str: str) -> str:
    if not hex_str:
        return ""
    try:
        blob = bytes.fromhex(hex_str)
        idx = blob.find(b"NSString")
        if idx != -1:
            sub = blob[idx + 8:]
            plus = sub.find(b"+")
            if 0 <= plus <= 12:
                p = plus + 1
                first = sub[p]
                if first == 0x81:
                    length = int.from_bytes(sub[p + 1:p + 3], "little")
                    start = p + 3
                elif first == 0x82:
                    length = int.from_bytes(sub[p + 1:p + 5], "little")
                    start = p + 5
                elif first == 0x83:
                    length = int.from_bytes(sub[p + 1:p + 4], "little")
                    start = p + 4
                else:
                    length = first
                    start = p + 1
                return sub[start:start + length].decode("utf-8", errors="ignore").strip("\x00\ufffc \t\r\n")
    except Exception:
        pass
    return ""


def apple_ts_to_ms(val) -> int:
    if not val:
        return int(time.time() * 1000)
    v = float(val)
    if v > 1e12:
        v = v / 1e9
    return int((v + APPLE_EPOCH_OFFSET) * 1000)


def ensure_mac_awake() -> None:
    run_mac("pgrep -x caffeinate >/dev/null 2>&1 || (nohup /usr/bin/caffeinate -dimsu >/dev/null 2>&1 &)")


def sync_contacts() -> dict:
    contacts = {}
    if os.path.exists(CONTACTS_CACHE_PATH):
        try:
            with open(CONTACTS_CACHE_PATH, "r", encoding="utf-8") as f:
                cached = json.load(f)
                if isinstance(cached, dict):
                    contacts.update({str(k): str(v) for k, v in cached.items()})
        except Exception:
            pass

    zsh = """
find "$HOME/Library/Application Support/AddressBook" -name "AddressBook-v22.abcddb" 2>/dev/null | while read -r db; do
  /usr/bin/sqlite3 -readonly -json "$db" "
    SELECT p.ZFULLNUMBER AS phone,
           TRIM(COALESCE(r.ZFIRSTNAME,'') || ' ' || COALESCE(r.ZLASTNAME,'')) AS name,
           COALESCE(r.ZORGANIZATION,'') AS org,
           COALESCE(r.ZNICKNAME,'') AS nick
    FROM ZABCDPHONENUMBER p
    JOIN ZABCDRECORD r ON p.ZOWNER = r.Z_PK
    WHERE p.ZFULLNUMBER IS NOT NULL;
  " 2>/dev/null
done
"""
    out = run_mac(zsh, timeout=20).strip()
    for chunk in re.findall(r"\[.*?\]", out, flags=re.S):
        try:
            rows = json.loads(chunk)
            def label_score(lbl: str) -> int:
                s = lbl.strip()
                if not s:
                    return 0
                # Prefer explicit nicknames/notes (":", "(", single-word role like "Wife") over bare "First M"
                if ":" in s or "(" in s:
                    return 4
                if len(s.split()) == 1:
                    return 3
                if re.match(r"^[A-Za-z]+\s+[A-Za-z]\.?$", s):
                    return 1
                return 2

            for row in rows:
                n10 = norm10(row.get("phone", ""))
                nick = (row.get("nick") or "").strip()
                name = (row.get("name") or "").strip()
                org = (row.get("org") or "").strip()
                label = nick or name or org
                if n10 and label:
                    prev = contacts.get(n10, "")
                    if not prev or label_score(label) > label_score(prev):
                        contacts[n10] = label
        except Exception:
            continue

    resp = api_req("POST", "/contacts", {"contacts": contacts})
    log(f"Contacts synced: {resp.get('count', len(contacts))} verified numbers")
    return contacts


def load_state():
    if os.path.exists(STATE_PATH):
        try:
            with open(STATE_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return None


def save_state(state: dict) -> None:
    os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f)
    os.replace(tmp, STATE_PATH)


def get_initial_cursors() -> dict:
    zsh = """
SMS_MAX=$(/usr/bin/sqlite3 -readonly "$HOME/Library/Messages/chat.db" "SELECT COALESCE(MAX(ROWID), 0) FROM message;" 2>/dev/null || echo 0)
CALL_MAX=$(/usr/bin/sqlite3 -readonly "$HOME/Library/Application Support/CallHistoryDB/CallHistory.storedata" "SELECT COALESCE(MAX(Z_PK), 0) FROM ZCALLRECORD;" 2>/dev/null || echo 0)
echo "{\\"sms_max\\": $SMS_MAX, \\"call_max\\": $CALL_MAX}"
"""
    data = json.loads(run_mac(zsh).strip())
    return {
        "last_sms_rowid": max(0, int(data.get("sms_max", 0)) - 5),
        "last_call_pk": max(0, int(data.get("call_max", 0)) - 200),
    }


def poll_mac_events(state: dict, contacts: dict) -> None:
    last_sms = int(state.get("last_sms_rowid", 0))
    last_call = int(state.get("last_call_pk", 0))

    zsh = f"""
SMS_JSON=$(/usr/bin/sqlite3 -readonly -json "$HOME/Library/Messages/chat.db" "
  SELECT m.ROWID AS rowid,
         m.guid AS guid,
         m.text AS text,
         HEX(m.attributedBody) AS attr_hex,
         m.is_from_me AS is_from_me,
         m.error AS err_code,
         m.date AS date_raw,
         COALESCE(h.id, '') AS handle_addr,
         COALESCE(c.chat_identifier, '') AS chat_ident,
         COALESCE(c.guid, '') AS chat_guid,
         COALESCE(c.style, 45) AS chat_style,
         COALESCE(c.display_name, '') AS chat_name,
         COALESCE((
           SELECT GROUP_CONCAT(h2.id, ',')
           FROM chat_handle_join chj
           JOIN handle h2 ON h2.ROWID = chj.handle_id
           WHERE chj.chat_id = c.ROWID
         ), '') AS participants
  FROM message m
  LEFT JOIN handle h ON m.handle_id = h.ROWID
  LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
  LEFT JOIN chat c ON c.ROWID = cmj.chat_id
  WHERE m.ROWID > {last_sms}
  GROUP BY m.ROWID
  ORDER BY m.ROWID ASC
  LIMIT 150;
" 2>/dev/null)
CALL_JSON=$(/usr/bin/sqlite3 -readonly -json "$HOME/Library/Application Support/CallHistoryDB/CallHistory.storedata" "
  SELECT c.Z_PK AS pk,
         COALESCE(c.ZUNIQUE_ID, CAST(c.Z_PK AS TEXT)) AS uid,
         COALESCE(NULLIF(CAST(c.ZADDRESS AS TEXT), ''), h.ZNORMALIZEDVALUE, h.ZVALUE, '') AS addr,
         COALESCE(c.ZNAME, '') AS zname,
         COALESCE(c.ZORIGINATED, 0) AS originated,
         COALESCE(c.ZANSWERED, 0) AS answered,
         COALESCE(c.ZDATE, 0) AS zdate
  FROM ZCALLRECORD c
  LEFT JOIN Z_2REMOTEPARTICIPANTHANDLES rph ON rph.Z_2REMOTEPARTICIPANTCALLS = c.Z_PK
  LEFT JOIN ZHANDLE h ON h.Z_PK = rph.Z_3REMOTEPARTICIPANTHANDLES
  WHERE c.Z_PK > {last_call}
  GROUP BY c.Z_PK
  ORDER BY c.Z_PK ASC
  LIMIT 250;
" 2>/dev/null)
printf '{{"sms": %s, "calls": %s}}\\n' "${{SMS_JSON:-[]}}" "${{CALL_JSON:-[]}}"
"""
    raw = run_mac(zsh).strip()
    payload = json.loads(raw) if raw else {"sms": [], "calls": []}
    dirty = False

    for m in payload.get("sms") or []:
        rowid = int(m["rowid"])
        err_code = int(m.get("err_code") or 0)
        body = (m.get("text") or "").strip() or decode_attributed_body(m.get("attr_hex") or "")
        handle_addr = (m.get("handle_addr") or "").strip()
        chat_ident = (m.get("chat_ident") or "").strip()
        chat_guid = (m.get("chat_guid") or "").strip()
        chat_style = int(m.get("chat_style") or 45)
        chat_name = (m.get("chat_name") or "").strip()
        part_raw = [x.strip() for x in (m.get("participants") or "").split(",") if x.strip()]
        is_group = (chat_style == 43) or is_group_guid(chat_guid) or (len(part_raw) > 1)
        is_from_me = int(m.get("is_from_me") or 0) == 1

        if is_group:
            resolved_names = []
            any_contact = False
            seen_p = set()
            for raw_p in part_raw:
                pn10 = norm10(raw_p)
                key_p = pn10 or raw_p.lower()
                if key_p in seen_p:
                    continue
                seen_p.add(key_p)
                cname = contacts.get(pn10) if pn10 else None
                if cname:
                    any_contact = True
                    short = cname.split("(")[0].strip().split()[0]
                    resolved_names.append(short or cname)
                else:
                    resolved_names.append(raw_p[-4:] if pn10 else raw_p[:12])
            if chat_name:
                clean_cname = re.sub(r"\s+", " ", chat_name).strip()
                sender_name = f"GRP: {clean_cname}"
            elif resolved_names:
                head = ", ".join(resolved_names[:2])
                extra = f" +{len(resolved_names) - 2}" if len(resolved_names) > 2 else ""
                sender_name = f"GRP: {head}{extra}"
            else:
                sender_name = "GRP: Group Chat"
            h_n10 = norm10(handle_addr)
            if is_from_me:
                from_name = "You"
            else:
                h_name = contacts.get(h_n10) if h_n10 else None
                from_name = (h_name.split("(")[0].strip().split()[0] if h_name else (handle_addr or "Member"))
            post_addr = chat_guid or chat_ident
            is_contact = any_contact or bool(chat_name)
        else:
            addr = handle_addr or chat_ident
            n10 = norm10(addr)
            sender_name = contacts.get(n10) or addr or "Unknown"
            post_addr = f"+1{n10}" if n10 else addr
            is_contact = bool(n10 and n10 in contacts)
            from_name = None

        if body and err_code == 0:
            payload_sms = {
                "id": f"mac-sms-{m.get('guid') or rowid}",
                "sender": sender_name,
                "address": post_addr,
                "chatGuid": chat_guid or None,
                "isGroup": is_group,
                "body": body,
                "ts": apple_ts_to_ms(m.get("date_raw")),
                "direction": "out" if is_from_me else "in",
                "isContact": is_contact,
            }
            if from_name:
                payload_sms["fromName"] = from_name
            api_req("POST", "/sms/incoming", payload_sms)
            who = f"{sender_name} [{from_name}]" if is_group and from_name else sender_name
            log(f"SMS rowid={rowid} ({'out' if is_from_me else 'in'}) {who}: {body[:40]}")
        elif err_code != 0:
            log(f"SMS rowid={rowid} FAILED in Messages.app (error={err_code}) for {sender_name}")
        state["last_sms_rowid"] = max(int(state.get("last_sms_rowid", 0)), rowid)
        dirty = True

    for c in payload.get("calls") or []:
        pk = int(c["pk"])
        addr = (c.get("addr") or "").strip()
        zname = (c.get("zname") or "").strip()
        n10 = norm10(addr)
        caller = contacts.get(n10) if n10 else None
        is_contact = bool(caller)
        if not caller and n10 and zname and re.search(r"[A-Za-z]", zname) and "@" not in zname:
            caller = zname
            is_contact = True
        if n10:
            disp_caller = caller or f"+1{n10}"
            originated = int(c.get("originated") or 0) == 1
            answered = int(c.get("answered") or 0) == 1
            status = "outgoing" if originated else ("answered" if answered else "missed")
            api_req("POST", "/calls/incoming", {
                "id": f"mac-call-{c.get('uid') or pk}",
                "caller": disp_caller,
                "address": f"+1{n10}",
                "status": status,
                "ts": apple_ts_to_ms(c.get("zdate")),
                "isContact": is_contact,
            })
            log(f"Call pk={pk} ({status}, contact={is_contact}) {disp_caller}")
        state["last_call_pk"] = max(int(state.get("last_call_pk", 0)), pk)
        dirty = True

    if dirty:
        save_state(state)


def send_pending_outbox() -> None:
    res = api_req("GET", "/sms/pending?relay=mac")
    item = res.get("item") if isinstance(res, dict) else None
    if not item:
        return
    target = (item.get("chatGuid") or item.get("address") or item.get("recipient") or item.get("sender") or "").strip()
    body = (item.get("body") or "").strip()
    if not target or not body:
        return

    b64_body = base64.b64encode(body.encode("utf-8")).decode("ascii")

    if bool(item.get("isGroup")) or is_group_guid(target):
        b64_guid = base64.b64encode(target.encode("utf-8")).decode("ascii")
        zsh_grp = f"""
TGUID=$(printf '%s' '{b64_guid}' | /usr/bin/base64 -D)
BODY=$(printf '%s' '{b64_body}' | /usr/bin/base64 -D)
/usr/bin/osascript - "$TGUID" "$BODY" <<'APPLESCRIPT'
on run argv
  set tGuid to item 1 of argv
  set tBody to item 2 of argv
  set shortId to tGuid
  if tGuid contains ";+;" then
    set AppleScript's text item delimiters to ";+;"
    set shortId to text item 2 of tGuid
    set AppleScript's text item delimiters to ""
  end if
  tell application "Messages"
    try
      send tBody to (text chat id tGuid)
      return "sent:group-textchat:" & tGuid
    end try
    try
      send tBody to (chat id tGuid)
      return "sent:group-chatid:" & tGuid
    end try
    repeat with c in chats
      try
        set cid to (id of c as text)
        if cid is tGuid or cid contains shortId then
          send tBody to c
          return "sent:group-match:" & cid
        end if
      end try
    end repeat
  end tell
  error "group chat not found: " & tGuid
end run
APPLESCRIPT
"""
        way = run_mac(zsh_grp, timeout=20).strip()
        log(f"Sent queued GROUP reply to {target} [svc={way}]")
        return

    n10 = norm10(target)
    lookup_tail = n10 if n10 else re.sub(r"[^0-9A-Za-z@.+_-]", "", target)
    e164 = f"+1{n10}" if n10 else target
    b64_target = base64.b64encode(e164.encode("utf-8")).decode("ascii")

    zsh = f"""
TARGET=$(printf '%s' '{b64_target}' | /usr/bin/base64 -D)
BODY=$(printf '%s' '{b64_body}' | /usr/bin/base64 -D)
PREF_SVC=$(/usr/bin/sqlite3 -readonly "$HOME/Library/Messages/chat.db" "
  SELECT m.service
  FROM message m
  JOIN chat_message_join cmj ON cmj.message_id = m.ROWID
  JOIN chat c ON c.ROWID = cmj.chat_id
  LEFT JOIN handle h ON m.handle_id = h.ROWID
  WHERE c.style = 45
    AND (h.id LIKE '%{lookup_tail}' OR c.chat_identifier LIKE '%{lookup_tail}')
    AND m.error = 0
    AND m.service IS NOT NULL
  ORDER BY m.ROWID DESC
  LIMIT 1;
" 2>/dev/null)
PREF_SVC="${{PREF_SVC:-iMessage}}"

/usr/bin/osascript - "$TARGET" "$BODY" "$PREF_SVC" <<'APPLESCRIPT'
on run argv
  set tBuddy to item 1 of argv
  set tBody to item 2 of argv
  set prefSvc to item 3 of argv
  tell application "Messages"
    if prefSvc is not "iMessage" then
      repeat with acc in (every account whose service type = SMS and enabled is true)
        try
          send tBody to participant tBuddy of acc
          return "sent:sms:" & (id of acc)
        end try
      end repeat
    end if
    repeat with acc in (every account whose service type = iMessage and enabled is true)
      try
        if (count of chats of acc) > 0 then
          send tBody to participant tBuddy of acc
          return "sent:imessage-active:" & (id of acc)
        end if
      end try
    end repeat
    repeat with acc in (every account whose service type = iMessage and enabled is true)
      try
        send tBody to participant tBuddy of acc
        return "sent:imessage-any:" & (id of acc)
      end try
    end repeat
    repeat with acc in (every account whose service type = SMS and enabled is true)
      try
        send tBody to participant tBuddy of acc
        return "sent:sms-fallback:" & (id of acc)
      end try
    end repeat
  end tell
end run
APPLESCRIPT
"""
    way = run_mac(zsh, timeout=20).strip()
    log(f"Sent queued reply to {e164} [svc={way}]")


def main() -> None:
    if not MAC_SSH:
        log("MAC_SSH is not set in environment or backend/.env — skipping Mac relay.")
        sys.exit(1)
    log(f"Starting OM3GA Mac Relay v2 -> {MAC_SSH}")
    contacts = {}
    last_contact_sync = 0.0
    state = load_state()

    while True:
        try:
            if time.time() - last_contact_sync > 900 or not contacts:
                ensure_mac_awake()
                contacts = sync_contacts()
                last_contact_sync = time.time()

            if state is None:
                state = get_initial_cursors()
                save_state(state)
                log(f"Initialized cursors: {state}")

            poll_mac_events(state, contacts)
            send_pending_outbox()
        except Exception as e:
            log(f"Loop warning: {e}")
            time.sleep(3)
        time.sleep(2)


if __name__ == "__main__":
    main()
