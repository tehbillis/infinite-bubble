'use strict';
// Runs the game's plain browser scripts inside a Node vm context, in the order
// index.html loads them, so the pure logic (board, bot, levels, saves) can be
// used without a browser. Used by tools/sim.js and the unit tests.
//
//   const { Board, GRID } = load(['util.js', 'board.js']);
//
// Scripts share one global scope, as in the page, so a later file sees an
// earlier file's top-level names. The returned object reads any of those
// names, top-level const and class included, which never become properties
// of the global object.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS_DIR = path.join(__dirname, '..', 'js');

// The logic files, in page order: everything below the DOM.
const LOGIC = ['util.js', 'board.js', 'solver.js', 'calibration.js', 'levels.js'];

function load(files = LOGIC, { globals = {} } = {}) {
  const ctx = vm.createContext({ console, Math, ...globals });
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), ctx, { filename: file });
  }
  return new Proxy({}, {
    get(_, name) {
      if (typeof name !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(name)) return undefined;
      return vm.runInContext(`typeof ${name} === 'undefined' ? undefined : ${name}`, ctx);
    },
  });
}

module.exports = { load, LOGIC };
