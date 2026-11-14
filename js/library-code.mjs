/**
 * The record page's code drawer, as a script of its own (js/library-code.js):
 * the parser and the highlighting tags, loaded the first time a record is
 * shown (js/library/code-loader.mjs), on home's Library and in the editor's
 * Library window. Nothing else.
 */
import { pageCode, pageFunctions } from './library/library-page-code.mjs';

globalThis.LibraryCode = { draw: pageCode, functions: pageFunctions };
