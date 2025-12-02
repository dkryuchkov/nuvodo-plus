#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

log()  { printf '==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }

export NETLIFY_CONFIG_HOME="${ROOT_DIR}/.netlify_config"
export XDG_CONFIG_HOME="${ROOT_DIR}/.config"
export NETLIFY_CLI_UPDATE_NOTIFIER=false
mkdir -p "$NETLIFY_CONFIG_HOME" "$XDG_CONFIG_HOME"

if [[ ! -f .env ]]; then
  warn "Missing .env file - aborting."
  exit 1
fi

set -a
source .env
set +a

export NETLIFY_AUTH_TOKEN="${NETLIFY_TOKEN:-}"
export GH_TOKEN="${GH_PAT:-}"

DESIRED_SLUG="nuvodo"
WORKFLOW_ENVIRONMENTS=()

discover_workflow_environments() {
  mapfile -t WORKFLOW_ENVIRONMENTS < <(
python - <<'PY'
import glob

def strip_quotes(value: str) -> str:
    value = value.strip()
    if value[:1] == value[-1:] and value.startswith(("\"", "'")):
        return value[1:-1]
    return value

environments = set()
for path in glob.glob(".github/workflows/*.yml"):
    try:
        lines = open(path, encoding="utf-8").read().splitlines()
    except OSError:
        continue
    for idx, line in enumerate(lines):
        stripped = line.strip()
        if not stripped.startswith("environment:"):
            continue
        inline = stripped[len("environment:"):].strip()
        if inline:
            if inline.startswith("{") and "name" in inline:
                parts = inline.replace("{", "").replace("}", "").split(",")
                for part in parts:
                    key, _, value = part.partition(":")
                    if key.strip() == "name":
                        environments.add(strip_quotes(value))
                        break
            else:
                environments.add(strip_quotes(inline))
                continue
        # multi-line block
        current_indent = len(line) - len(line.lstrip(" "))
        for inner_idx in range(idx + 1, len(lines)):
            inner_line = lines[inner_idx]
            if not inner_line.strip():
                continue
            indent = len(inner_line) - len(inner_line.lstrip(" "))
            if indent <= current_indent:
                break
            inner = inner_line.strip()
            if inner.startswith("name:"):
                environments.add(strip_quotes(inner.split(":", 1)[1]))
                break
PY
) || true
  # Deduplicate while preserving order
  local unique=()
  local seen=""
  for env in "${WORKFLOW_ENVIRONMENTS[@]}"; do
    [[ -z "$env" ]] && continue
    if [[ ":$seen:" != *":$env:"* ]]; then
      unique+=("$env")
      seen="${seen}:$env"
    fi
  done
  WORKFLOW_ENVIRONMENTS=("${unique[@]}")
}

ensure_github_environment() {
  local repo_slug="$1"
  local environment_name="$2"
  [[ -z "$environment_name" ]] && return

  local existing_envs=""
  if ! existing_envs="$(gh api "repos/${repo_slug}/environments" --paginate --jq '.environments[].name' 2>/dev/null)"; then
    warn "Unable to fetch GitHub environments; skipping environment sync."
    return
  fi

  if printf '%s\n' "$existing_envs" | grep -Fxq "$environment_name"; then
    log "GitHub environment '${environment_name}' already exists."
    return
  fi

  if gh api --method PUT "repos/${repo_slug}/environments/${environment_name}" \
      -H "Accept: application/vnd.github+json" \
      -f wait_timer=0 >/dev/null 2>&1; then
    log "Created GitHub environment '${environment_name}'."
  else
    warn "Failed to create GitHub environment '${environment_name}'."
  fi
}

sync_environment_variables() {
  local repo_slug="$1"
  local environment_name="$2"
  [[ -z "$environment_name" ]] && return

  local variable_keys=("APP_BASE_URL" "NETLIFY_SITE_NAME" "NETLIFY_SITENAME" "NETLIFY_SITE_URL")
  local key value
  for key in "${variable_keys[@]}"; do
    value="${!key:-}"
    [[ -z "$value" ]] && continue
    if gh variable set "$key" --env "$environment_name" --repo "$repo_slug" --body "$value" >/dev/null 2>&1; then
      log "Published GitHub environment variable ${key} (${environment_name})."
    else
      warn "Failed to publish GitHub environment variable ${key} (${environment_name})."
    fi
  done
}

read_state_site_id() {
  if [[ -f .netlify/state.json ]]; then
    python - <<'PY' 2>/dev/null || true
import json
from pathlib import Path
try:
    data = json.loads(Path(".netlify/state.json").read_text())
except Exception:
    data = {}
print(data.get("siteId", ""))
PY
  fi
}

write_state_site_id() {
  local site_id="$1"
  mkdir -p .netlify
  cat > .netlify/state.json <<JSON
{
  "siteId": "$site_id"
}
JSON
}

ensure_git_repo() {
  if [[ ! -d .git ]]; then
    log "Initializing git repository"
    git init
    git branch -M main
  fi

  if [[ -n "${GH_USER:-}" ]]; then
    git config user.name "$GH_USER"
  fi
  if [[ -n "${GH_EMAIL:-}" ]]; then
    git config user.email "$GH_EMAIL"
  fi
}

ensure_git_remote() {
  if git remote | grep -q '^origin$'; then
    return
  fi

  if [[ -z "${GH_USER:-}" || -z "${REPO_NAME:-}" ]]; then
    warn "GH_USER or REPO_NAME missing; skipping GitHub remote setup."
    return
  fi

  local repo_slug="${GH_USER}/${REPO_NAME}"
  local repo_url="https://github.com/${repo_slug}.git"

  log "Configuring git remote origin -> ${repo_url}"
  git remote add origin "$repo_url" 2>/dev/null || git remote set-url origin "$repo_url"

  if command -v gh >/dev/null 2>&1; then
    if gh repo view "$repo_slug" >/dev/null 2>&1; then
      log "GitHub repository ${repo_slug} already exists."
    else
      if gh repo create "$repo_slug" --private --source . --remote origin >/dev/null 2>&1; then
        log "Created GitHub repository ${repo_slug}."
      else
        warn "Unable to reach GitHub API; repository may need to be created manually."
      fi
    fi
  else
    warn "GitHub CLI not installed; skipping repository provisioning."
  fi
}

link_netlify_offline() {
  local slug="$1"
  local site_id_hint="$2"
  local site_id="$site_id_hint"

  if [[ -z "$site_id" ]]; then
    site_id="$(read_state_site_id || true)"
  fi
  if [[ -z "$site_id" ]]; then
    warn "Cannot determine Netlify site ID for offline linking; skipping."
    return
  fi

  write_state_site_id "$site_id"
  log "Linked project to Netlify site '${slug}' using local state (offline mode)."
}

setup_netlify() {
  if [[ ! "${WANT_NETLIFY:-n}" =~ ^([Yy])$ ]]; then
    log "Netlify integration disabled (WANT_NETLIFY not set to y)."
    return
  fi

  if [[ -z "${NETLIFY_TOKEN:-}" ]]; then
    warn "NETLIFY_TOKEN missing; skipping Netlify automation."
    return
  fi

  if ! command -v netlify >/dev/null 2>&1; then
    warn "Netlify CLI not installed; writing state file only."
    link_netlify_offline "${NETLIFY_SITENAME:-$DESIRED_SLUG}" "${NETLIFY_SITEID:-${NETLIFY_SITE_ID:-}}"
    return
  fi

  export NETLIFY_AUTH_TOKEN="$NETLIFY_TOKEN"
  local slug="${NETLIFY_SITENAME:-$DESIRED_SLUG}"
  slug="$DESIRED_SLUG"
  local site_id="${NETLIFY_SITEID:-${NETLIFY_SITE_ID:-}}"
  local account_slug="${NETLIFY_ACCOUNT_SLUG:-}"
  local api_available=1

  local site_list=""
  if site_list="$(netlify sites:list --json 2>/dev/null)"; then
    :
  else
    api_available=0
  fi

  if (( api_available )) && [[ -z "$account_slug" ]]; then
    account_slug="$(
      SITE_LIST_JSON="$site_list" python - <<'PY' 2>/dev/null
import json, os
data = []
try:
    data = json.loads(os.environ.get("SITE_LIST_JSON") or "[]")
except json.JSONDecodeError:
    data = []
slug = ''
for site in data:
    slug = site.get('account_slug')
    if slug:
        break
print(slug or '')
PY
    )"
    account_slug="${account_slug//$'\n'/}"
  fi

  if (( api_available )); then
    if [[ -z "$site_id" ]]; then
      site_id="$(
        SITE_LIST_JSON="$site_list" SITE_SLUG="$slug" python - <<'PY' 2>/dev/null
import json, os
sites = []
try:
    sites = json.loads(os.environ.get("SITE_LIST_JSON") or "[]")
except json.JSONDecodeError:
    sites = []
slug = os.environ.get("SITE_SLUG", "")
for site in sites:
    name = site.get("name") or ""
    url = site.get("url") or ""
    ssl_url = site.get("ssl_url") or ""
    if name == slug or url.startswith(f"https://{slug}.") or ssl_url.startswith(f"https://{slug}."):
        print(site.get("id") or "")
        break
PY
      )"
      site_id="${site_id//$'\n'/}"
    fi

    if [[ -z "$site_id" && -n "$account_slug" ]]; then
      if netlify sites:create --name "$slug" --json --account-slug "$account_slug" >/dev/null 2>&1; then
        log "Created Netlify site '${slug}'."
        site_list="$(netlify sites:list --json --account-slug "$account_slug" 2>/dev/null || echo '[]')"
        site_id="$(
          SITE_LIST_JSON="$site_list" SITE_SLUG="$slug" python - <<'PY' 2>/dev/null
import json, os
sites = []
try:
    sites = json.loads(os.environ.get("SITE_LIST_JSON") or "[]")
except json.JSONDecodeError:
    sites = []
slug = os.environ.get("SITE_SLUG", "")
for site in sites:
    name = site.get("name") or ""
    url = site.get("url") or ""
    ssl_url = site.get("ssl_url") or ""
    if name == slug or url.startswith(f"https://{slug}.") or ssl_url.startswith(f"https://{slug}."):
        print(site.get("id") or "")
        break
PY
        )"
        site_id="${site_id//$'\n'/}"
      else
        warn "Failed to create Netlify site '${slug}'. Operating in offline mode."
        api_available=0
      fi
    fi
  fi

  if [[ -z "$site_id" ]]; then
    link_netlify_offline "$slug" "${NETLIFY_SITEID:-${NETLIFY_SITE_ID:-}}"
    return
  fi

  if (( api_available )) && netlify link --id "$site_id" >/dev/null 2>&1; then
    log "Linked project to Netlify site '${slug}' (via CLI)."
  else
    warn "Unable to link using Netlify CLI; writing local state."
    link_netlify_offline "$slug" "$site_id"
  fi

  export NETLIFY_SITE_ID="$site_id"
  export NETLIFY_SITE_NAME="$slug"

  if (( api_available )); then
    declare -A env_map=(
      [DEEPSEEK_API_KEY]="${DEEPSEEK_API_KEY:-}"
      [GMAIL_CLIENT_ID]="${GMAIL_CLIENT_ID:-}"
      [GMAIL_CLIENT_SECRET]="${GMAIL_CLIENT_SECRET:-}"
      [GMAIL_REFRESH_TOKEN]="${GMAIL_REFRESH_TOKEN:-}"
      [GMAIL_SENDER]="${GMAIL_SENDER:-}"
    )
    for key in "${!env_map[@]}"; do
      value="${env_map[$key]}"
      if [[ -n "$value" ]]; then
        if netlify env:set "$key" "$value" >/dev/null 2>&1; then
          log "Synced Netlify environment variable ${key}."
        else
          warn "Failed to set Netlify environment variable ${key}."
        fi
      else
        warn "Environment variable ${key} missing – not synced to Netlify."
      fi
    done
  else
    warn "Netlify API unavailable; skipped remote env variable sync."
  fi

  if command -v gh >/dev/null 2>&1; then
    local repo_slug="${GH_USER:-}/${REPO_NAME:-}"
    if [[ -n "${GH_USER:-}" && -n "${REPO_NAME:-}" ]]; then
      if ((${#WORKFLOW_ENVIRONMENTS[@]})); then
        local env_name
        for env_name in "${WORKFLOW_ENVIRONMENTS[@]}"; do
          ensure_github_environment "$repo_slug" "$env_name"
          sync_environment_variables "$repo_slug" "$env_name"
        done
      fi
      local secrets_json
      if secrets_json="$(gh secret list --repo "$repo_slug" --json name 2>/dev/null)"; then
        has_secret() {
          local key="$1"
          printf '%s' "$secrets_json" | KEY="$key" python - <<'PY'
import json, sys, os
data = sys.stdin.read().strip() or "[]"
try:
    secrets = json.loads(data)
except json.JSONDecodeError:
    secrets = []
key = os.environ.get("KEY", "")
print(any((item.get("name") == key) for item in secrets))
PY
        }
        update_secret() {
          local name="$1"
          local value="$2"
          if [[ -z "$value" ]]; then
            return
          fi
          if [[ "$(has_secret "$name")" != "True" ]]; then
            if gh secret set "$name" --body "$value" --repo "$repo_slug" >/dev/null 2>&1; then
              log "Published GitHub secret ${name}."
            else
              warn "Failed to publish GitHub secret ${name}."
            fi
          fi
        }
        set_environment_secret() {
          local env_name="$1"
          local secret_name="$2"
          local secret_value="$3"
          if [[ -z "$secret_value" ]]; then
            return
          fi
          if gh secret set "$secret_name" --env "$env_name" --repo "$repo_slug" --body "$secret_value" >/dev/null 2>&1; then
            log "Published GitHub environment secret ${secret_name} (${env_name})."
          else
            warn "Failed to publish GitHub environment secret ${secret_name} (${env_name})."
          fi
        }

        local required_secrets=()
        mapfile -t required_secrets < <(
python - <<'PY'
import glob, re
secrets = []
for path in glob.glob(".github/workflows/*.yml"):
    try:
        text = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        continue
    for name in re.findall(r"secrets\\.([A-Za-z0-9_]+)", text):
        if name not in secrets:
            secrets.append(name)
for name in secrets:
    print(name)
PY
) || true

        local extra_secret
        for extra_secret in NETLIFY_SITE_NAME GMAIL_CLIENT_ID GMAIL_CLIENT_SECRET GMAIL_REFRESH_TOKEN GMAIL_SENDER DEEPSEEK_API_KEY; do
          if [[ -n "${!extra_secret:-}" ]]; then
            required_secrets+=("$extra_secret")
          fi
        done

        declare -A secret_env_map=(
          [NETLIFY_AUTH_TOKEN]="NETLIFY_AUTH_TOKEN NETLIFY_TOKEN"
          [NETLIFY_SITE_ID]="NETLIFY_SITE_ID NETLIFY_SITEID"
          [NETLIFY_SITE_NAME]="NETLIFY_SITE_NAME NETLIFY_SITENAME"
        )

        secret_value() {
          local name="$1"
          local candidates="${secret_env_map[$name]:-$name}"
          local var
          for var in $candidates; do
            if [[ -n "${!var:-}" ]]; then
              printf '%s' "${!var}"
              return 0
            fi
          done
          return 1
        }

        local seen=()
        local required
        for required in "${required_secrets[@]}"; do
          [[ -z "$required" ]] && continue
          local already=0
          local existing
          for existing in "${seen[@]}"; do
            if [[ "$existing" == "$required" ]]; then
              already=1
              break
            fi
          done
          (( already )) && continue
          seen+=("$required")

          local value=""
          if value="$(secret_value "$required")"; then
            update_secret "$required" "$value"
            if ((${#WORKFLOW_ENVIRONMENTS[@]})); then
              for env_name in "${WORKFLOW_ENVIRONMENTS[@]}"; do
                set_environment_secret "$env_name" "$required" "$value"
              done
            fi
          else
            warn "Missing environment value for GitHub secret ${required}."
          fi
        done
      else
        warn "Unable to retrieve GitHub secrets list; skipping secret sync."
      fi
    fi
  else
    warn "GitHub CLI not installed; skipped GitHub secret sync."
  fi
}

commit_and_push() {
  if [[ -z "$(git status --porcelain)" ]]; then
    log "No changes to commit."
    return
  fi

  git add .
  if git commit -m "chore: prepare netlify deployment" >/dev/null; then
    log "Created deployment commit."
  fi

  if git remote | grep -q '^origin$'; then
    if git push -u origin main >/dev/null 2>&1; then
      log "Pushed changes to origin/main."
    else
      warn "git push failed (offline or auth issue). Commit remains locally."
    fi
  else
    warn "No git remote configured; skipping push."
  fi
}

deploy_to_netlify() {
  if [[ ! "${WANT_NETLIFY:-n}" =~ ^([Yy])$ ]]; then
    log "Skipping Netlify deploy (WANT_NETLIFY not enabled)."
    return
  fi

  if ! command -v netlify >/dev/null 2>&1; then
    warn "Netlify CLI not installed; skipping Netlify deploy."
    return
  fi

  if [[ -z "${NETLIFY_AUTH_TOKEN:-}" && -n "${NETLIFY_TOKEN:-}" ]]; then
    export NETLIFY_AUTH_TOKEN="$NETLIFY_TOKEN"
  fi

  local site_id="${NETLIFY_SITE_ID:-}"
  if [[ -z "$site_id" ]]; then
    site_id="$(read_state_site_id || true)"
    if [[ -n "$site_id" ]]; then
      export NETLIFY_SITE_ID="$site_id"
    fi
  fi

  if [[ -z "$site_id" ]]; then
    warn "NETLIFY_SITE_ID unknown; cannot deploy."
    return
  fi

  if command -v npm >/dev/null 2>&1; then
    log "Building production bundle (npm run build)."
    if ! npm run build; then
      warn "npm run build failed; skipping Netlify deploy."
      return
    fi
  elif [[ ! -d dist ]]; then
    warn "No npm available and dist/ missing; skipping Netlify deploy."
    return
  fi

  local deploy_msg="deploy_netlify.sh $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  log "Deploying to Netlify (prod)."
  local cli_node_modules="/usr/local/lib/node_modules/netlify-cli/node_modules"
  if [[ -d "$cli_node_modules" ]]; then
    export NODE_PATH="$cli_node_modules${NODE_PATH:+:$NODE_PATH}"
  fi
  if netlify deploy --dir dist --prod --message "$deploy_msg"; then
    log "Netlify deployment finished."
  else
    warn "Netlify deploy failed."
  fi
}

discover_workflow_environments
ensure_git_repo
ensure_git_remote
setup_netlify
commit_and_push
deploy_to_netlify

log "deploy_netlify.sh completed."
