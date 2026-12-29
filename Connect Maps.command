#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
read -rs 'mapskey?Paste your Places API (New) key here and press Return. It will stay hidden. '
printf '\n'
printf '%s\n' "$mapskey" | node cli.mjs key
unset mapskey
