//app-wide event names in one place
export const AppEvents = {
  //conversations or messages were written
  conversationsChanged: 'CONVERSATIONS_CHANGED',
  //a user setting was written
  settingsChanged: 'SETTINGS_CHANGED',
  //another device wrote settings through sync
  settingsSynced: 'SETTINGS_SYNCED',
  syncCompleted: 'SYNC_COMPLETED',
  //cloud rows keep old dates, the hub must still get them
  cloudMerged: 'CLOUD_MERGED',
  //the paired hub can install a newer release
  hubUpdateAvailable: 'HUB_UPDATE_AVAILABLE',
  syncPinInvalidated: 'SYNC_PIN_INVALIDATED',
  overlayReopened: 'OVERLAY_REOPENED',
  //user left the overlay via home
  overlayLeaving: 'OVERLAY_LEAVING',
  //overlay shown or hidden
  overlayVisibility: 'OVERLAY_VISIBILITY',
  //a screen text selection is being dragged
  textSelectionDrag: 'TEXT_SELECTION_DRAG',
  openModelSelector: 'OPEN_MODEL_SELECTOR',
  //open settings at a given subpage
  openSettings: 'OPEN_SETTINGS',
  //open sampler at a given page
  openSampler: 'OPEN_SAMPLER',
  openBugReport: 'OPEN_BUG_REPORT',
  //a chat code block was tapped
  openCodePreview: 'OPEN_CODE_PREVIEW',
  //open full image preview
  openImagePreview: 'OPEN_IMAGE_PREVIEW',
  //a code file was saved, payload is its name
  codeDownloaded: 'CODE_DOWNLOADED',
  //mcp server state changed
  mcpServersChanged: 'MCP_SERVERS_CHANGED',
} as const;
