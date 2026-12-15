import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api, ChangeEvent, FocusAction, FocusWidgetState } from '@shared/types'

const inv = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const enc = (s: string): string => s.split('/').map(encodeURIComponent).join('/')

const api: Api = {
  workspace: {
    current: inv('ws:current') as Api['workspace']['current'],
    pick: inv('ws:pick') as Api['workspace']['pick'],
    open: inv('ws:open') as Api['workspace']['open'],
    close: inv('ws:close') as Api['workspace']['close'],
    recent: inv('ws:recent') as Api['workspace']['recent'],
    forget: inv('ws:forget') as Api['workspace']['forget'],
    reorder: inv('ws:reorder') as Api['workspace']['reorder'],
    updateOrg: inv('ws:updateOrg') as Api['workspace']['updateOrg'],
    trash: inv('ws:trash') as Api['workspace']['trash'],
    saveSettings: inv('ws:saveSettings') as Api['workspace']['saveSettings'],
    reveal: inv('ws:reveal') as Api['workspace']['reveal'],
    shareCheck: inv('ws:shareCheck') as Api['workspace']['shareCheck']
  },
  boards: {
    create: inv('board:create') as Api['boards']['create'],
    load: inv('board:load') as Api['boards']['load'],
    saveMeta: inv('board:saveMeta') as Api['boards']['saveMeta'],
    delete: inv('board:delete') as Api['boards']['delete'],
    duplicate: inv('board:duplicate') as Api['boards']['duplicate'],
    rename: inv('board:rename') as Api['boards']['rename'],
    reorder: inv('board:reorder') as Api['boards']['reorder'],
    reveal: inv('board:reveal') as Api['boards']['reveal'],
    exportMarkdown: inv('board:export') as Api['boards']['exportMarkdown'],
  },
  cards: {
    create: inv('card:create') as Api['cards']['create'],
    saveMany: inv('card:saveMany') as Api['cards']['saveMany'],
    delete: inv('card:delete') as Api['cards']['delete'],
    undelete: inv('card:undelete') as Api['cards']['undelete'],
  },
  attachments: {
    add: inv('att:add') as Api['attachments']['add'],
    addData: inv('att:addData') as Api['attachments']['addData'],
    open: inv('att:open') as Api['attachments']['open'],
    reveal: inv('att:reveal') as Api['attachments']['reveal'],
    remove: inv('att:remove') as Api['attachments']['remove'],
    url: (board, cardId, name) => `kanban://ws/${enc(`boards/${board}/attachments/${cardId}/${name}`)}`,
    pathForFile: (file) => webUtils.getPathForFile(file)
  },
  events: {
    save: inv('event:save') as Api['events']['save'],
    delete: inv('event:delete') as Api['events']['delete']
  },
  sprints: {
    save: inv('sprint:save') as Api['sprints']['save'],
    delete: inv('sprint:delete') as Api['sprints']['delete']
  },
  shell: {
    openExternal: inv('shell:openExternal') as Api['shell']['openExternal'],
    openFile: inv('shell:openFile') as Api['shell']['openFile']
  },
  profile: {
    get: inv('profile:get') as Api['profile']['get'],
    save: inv('profile:save') as Api['profile']['save']
  },
  app: {
    getPrefs: inv('app:getPrefs') as Api['app']['getPrefs'],
    setPrefs: inv('app:setPrefs') as Api['app']['setPrefs'],
    focusWindow: inv('app:focusWindow') as Api['app']['focusWindow'],
    theme: inv('app:theme') as Api['app']['theme'],
    version: inv('app:version') as Api['app']['version'],
    checkUpdate: inv('app:checkUpdate') as Api['app']['checkUpdate']
  },
  focus: {
    widget: inv('focus:widget') as Api['focus']['widget'],
    publish: inv('focus:publish') as Api['focus']['publish'],
    state: inv('focus:state') as Api['focus']['state'],
    action: inv('focus:action') as Api['focus']['action'],
    onState(cb) {
      const l = (_e: unknown, st: FocusWidgetState): void => cb(st)
      ipcRenderer.on('focus:state', l)
      return () => ipcRenderer.removeListener('focus:state', l)
    },
    onAction(cb) {
      const l = (_e: unknown, a: FocusAction): void => cb(a)
      ipcRenderer.on('focus:action', l)
      return () => ipcRenderer.removeListener('focus:action', l)
    },
    onWidgetClosed(cb) {
      const l = (): void => cb()
      ipcRenderer.on('focus:widgetClosed', l)
      return () => ipcRenderer.removeListener('focus:widgetClosed', l)
    }
  },
  capture: {
    context: inv('capture:context') as Api['capture']['context'],
    boards: inv('capture:boards') as Api['capture']['boards'],
    create: inv('capture:create') as Api['capture']['create'],
    close: inv('capture:close') as Api['capture']['close'],
    onOpen(cb) {
      const l = (): void => cb()
      ipcRenderer.on('capture:open', l)
      return () => ipcRenderer.removeListener('capture:open', l)
    }
  },
  myday: {
    collect: inv('myday:collect') as Api['myday']['collect'],
    complete: inv('myday:complete') as Api['myday']['complete'],
    reopen: inv('myday:reopen') as Api['myday']['reopen'],
    plan: inv('myday:plan') as Api['myday']['plan'],
    reorder: inv('myday:reorder') as Api['myday']['reorder']
  },
  agenda: {
    collect: inv('agenda:collect') as Api['agenda']['collect']
  },
  calendar: {
    openIcs: inv('cal:openIcs') as Api['calendar']['openIcs']
  },
  onChange(cb) {
    const listener = (_e: unknown, ev: ChangeEvent): void => cb(ev)
    ipcRenderer.on('ws:change', listener)
    return () => ipcRenderer.removeListener('ws:change', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
