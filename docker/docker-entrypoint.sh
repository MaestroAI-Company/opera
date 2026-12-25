#!/bin/sh
set -eu

html_dir="/usr/share/nginx/html"
config_path="$html_dir/config.json"
assetlinks_dir="$html_dir/.well-known"
assetlinks_path="$assetlinks_dir/assetlinks.json"

jq -n \
  --arg client_id "${OPERA_GOOGLE_WEB_CLIENT_ID:-}" \
  --arg share_url "${OPERA_SHARE_INSTANCE_URL:-}" '
  def trim: sub("^[ \\t\\r\\n]+"; "") | sub("[ \\t\\r\\n]+$"; "");
  ($client_id | trim) as $cid
  | ($share_url | trim) as $surl
  | {}
  | if $cid != "" then .googleWebClientId = $cid else . end
  | if $surl != "" then .shareInstanceUrl = $surl else . end
' > "$config_path"

raw_sha256=$(printf '%s' "${OPERA_ANDROID_ASSETLINKS_SHA256:-}" | jq -Rrs 'sub("^[ \\t\\r\\n]+"; "") | sub("[ \\t\\r\\n]+$"; "")')

if [ "$(printf '%s' "$raw_sha256" | tr '[:upper:]' '[:lower:]')" = "none" ]; then
  rm -f "$assetlinks_path"
elif [ -n "$raw_sha256" ]; then
  if ! fingerprints=$(printf '%s' "$raw_sha256" | jq -Rs '
    split(",")
    | map(sub("^[ \\t\\r\\n]+"; "") | sub("[ \\t\\r\\n]+$"; "") | ascii_upcase)
    | map(select(length > 0))
    | if length == 0 then error("empty") else . end
    | map(
        if test("^([0-9A-F]{2}:){31}[0-9A-F]{2}$") then .
        else error("invalid")
        end
      )
  '); then
    echo "error: OPERA_ANDROID_ASSETLINKS_SHA256 must be a comma-separated list of SHA-256 hex fingerprints (AA:BB:...) or none" >&2
    exit 1
  fi

  mkdir -p "$assetlinks_dir"
  jq -n --argjson fps "$fingerprints" '[
    {
      relation: [
        "delegate_permission/common.handle_all_urls",
        "delegate_permission/common.get_login_creds"
      ],
      target: {
        namespace: "android_app",
        package_name: "ai.maestro.opera",
        sha256_cert_fingerprints: $fps
      }
    }
  ]' > "$assetlinks_path"
fi
