// What the web POS may ask of the Windows app: print a receipt without a dialog, open the cash drawer, read and change the app's settings.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rebornDesktop", {
  isDesktop: true,
  printerRouting: 6, appVersion: "1.3.10", // bills forced counter USB/default, Wi-Fi fallback blocked; old apps send bills to Wi-Fi
  printHtml: (html, target) => ipcRenderer.invoke("reborn:print", html, target),
  openDrawer: () => ipcRenderer.invoke("reborn:drawer"),
  getConfig: () => ipcRenderer.invoke("reborn:config:get"),
  setConfig: (next) => ipcRenderer.invoke("reborn:config:set", next),
  printers: () => ipcRenderer.invoke("reborn:printers"),
  testDrawer: () => ipcRenderer.invoke("reborn:testDrawer"),
  testPrint: (target) => ipcRenderer.invoke("reborn:testPrint", target),
  songStatus: () => ipcRenderer.invoke("reborn:song:status"),
  setSongLink: (link) => ipcRenderer.invoke("reborn:song:set", link),
});
