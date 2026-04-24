import { Tray, Menu, nativeImage, app } from 'electron'
import { join } from 'node:path'

let tray: Tray | null = null

export function setupTray(
  onShow: () => void,
  onSync: () => void,
): void {
  const iconPath = join(__dirname, '../../resources/tray-iconTemplate.png')
  let icon: ReturnType<typeof nativeImage.createFromPath>
  try {
    icon = nativeImage.createFromPath(iconPath)
  } catch {
    icon = nativeImage.createEmpty()
  }

  tray = new Tray(icon)
  tray.setToolTip('Spool Daemon — capture sync')

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open Spool Daemon', click: onShow },
    { type: 'separator' },
    { label: 'Sync Now', click: onSync },
    { type: 'separator' },
    { label: 'Quit Spool Daemon', click: () => app.quit() },
  ])

  tray.setContextMenu(contextMenu)
  tray.on('click', onShow)
}
