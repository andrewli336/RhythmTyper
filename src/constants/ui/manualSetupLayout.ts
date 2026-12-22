// The Setup tab's hardcoded positions
export const MANUAL_SETUP_LAYOUT = {
  // Common X positions
  leftColumnX: 100,        // X position for all left column labels
  rightColumnX: 1000,      // X position for all right column headers and labels
  statusTextX: 1220,       // X position for status text (checkmarks, file info)
  mediaLabelsX: 750,       // X position for media file labels (Background, Video, Hitsounds)
  hitsoundsHelpTextX: 750, // X position for hitsounds help text

  // Common dimensions
  checkboxSize: 20,        // Size of checkbox for explicit content

  // Spacing and offset constants
  labelAboveInput: 15,     // Space between label and input field
  checkboxLabelYOffset: 10, // Vertical offset for checkbox label text
  hitsoundsLabelYOffset: 12, // Vertical centering offset for hitsounds label
  hitsoundsHelpTextYOffset: 10, // Offset for help text below hitsounds buttons
  hitsoundsDownloadButtonXOffset: 210, // X offset for download button from upload button
  hitsoundsDownloadButtonWidthAdjust: 30, // Width adjustment for download button

  // Section headers
  sectionHeaders: {
    mapInfo: 400,      // "Map Information" header (left column) - aligned with right column
  },

  // The input fields' Y positions (the hitboxes line up automatically)
  inputs: {
    title: 450,
    artist: 525,
    language: 605,
    description: 690,
    tags: 780,
    layersCheckbox: 845,     // Layers toggle (above custom keys)
    customKeysCheckbox: 875, // Custom keys checkbox (below tags)
  },
  // Custom options (setupTabLayout.getCustomOptionRect) start this far below the Custom checkbox
  customOptionOffset: 30,
  customOptionSpacing: 25,

  // Settings section positions
  settings: {
    header: 740,           // "Settings" header, lined up with the column shift
    previewButtons: 770,   // Preview time buttons
    odText: 840,           // "Overall Difficulty (OD):" text
    odSlider: 860,         // OD slider
    odValue: 850,          // OD value input
  },

  // Right column positions
  rightColumn: {
    mediaFiles: 400,       // "Media Files" header, lined up with the left column
    audio: 450,            // Audio upload button Y
    audioFileName: 465,    // Audio filename status
    audioDuration: 485,    // Audio duration text
    background: 520,       // Background image upload button Y
    backgroundLabel: 535,  // "Background Image:" label Y
    backgroundStatus: 535, // Background image status
    video: 590,            // Video upload button Y
    videoLabel: 605,       // "Video Background:" label Y
    videoStatus: 605,      // Video status
  }
};
