/**
 * Tampermonkey 版の入口。拡張機能ではページ側（MAIN world）と拡張機能側に分かれている
 * 2つのスクリプトを、ページ側1本にまとめて動かす。両者のやりとりは postMessage のままで動く。
 */
import "./page/index";
import "./content/main";
