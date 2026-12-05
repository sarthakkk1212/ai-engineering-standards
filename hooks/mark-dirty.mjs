#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit|NotebookEdit): remember that Claude changed
// files in this session, so the Stop check runs only when there is something
// new to check (not for a session that only read code or answered a question).

import { readInput, readState, writeState, safely } from "./lib/io.mjs";

safely(() => {
  const input = readInput();
  const state = readState(input.session_id);
  if (!state.dirty) writeState(input.session_id, { ...state, dirty: true });
});
