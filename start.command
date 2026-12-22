#!/bin/bash
# Start the server; open the URL printed in Terminal in your browser.
cd "$(dirname "$0")" || exit 1
python3 server.py
