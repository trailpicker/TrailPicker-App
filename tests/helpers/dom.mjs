// Real React + JSDOM, one isolated Node test process per suite. No browser/network/DB.
import { after, afterEach } from 'node:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://trailpicker.test/', pretendToBeVisual: true,
});
const { window } = dom;
const original = new Map();
for (const key of ['window','document','navigator','HTMLElement','Element','Node','Event','CustomEvent','MouseEvent','KeyboardEvent','DOMParser','localStorage','sessionStorage','MutationObserver','getComputedStyle','requestAnimationFrame','cancelAnimationFrame']) {
  original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  const value = key==='window'?window:['getComputedStyle','requestAnimationFrame','cancelAnimationFrame'].includes(key)?window[key].bind(window):window[key];
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
}
// JSDOM has no layout engine. Only the imperative scrolling boundary is stubbed.
if(!window.HTMLElement.prototype.scrollIntoView)window.HTMLElement.prototype.scrollIntoView=()=>{};
const rtl=await import('@testing-library/react');
afterEach(()=>{rtl.cleanup();window.localStorage.clear();window.sessionStorage.clear();});
after(()=>{dom.window.close();for(const [key,descriptor] of original){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
export const {render,fireEvent,act,within,waitFor,screen}=rtl;
