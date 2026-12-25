# BUILD A COMPLETE WEBSITE: ASCII MOTION STUDIO

You are a senior full-stack developer, creative coding engineer, UI/UX designer, and video-processing specialist.

Build a complete, production-quality web application called **ASCII MOTION STUDIO**.

This website transforms uploaded images and videos into beautiful, colorful, animated ASCII art. The output should look like the viral RGB ASCII portrait and ASCII animation videos seen on Instagram Reels, TikTok, and YouTube Shorts.

Do not build a basic image-to-text converter. Build a complete creative editing studio with real-time rendering, animated effects, video processing, and downloadable results.

## 1. Core objective

Users should be able to:

1. Open the website.
2. Upload an image or video.
3. Automatically convert it into colorful ASCII art.
4. Preview the result in real time.
5. Customize the appearance and animation.
6. Play, pause, and edit the animation.
7. Export the final ASCII artwork as an image, video, or GIF.

The entire experience should feel like a premium creative application.

Every feature must work. Do not create fake buttons, placeholder functionality, or static previews pretending to be live effects.

## 2. Technology stack

Use the following technologies:

- React
- Vite
- TypeScript
- Tailwind CSS
- HTML5 Canvas
- Web Workers for heavy processing
- WebCodecs API where supported
- FFmpeg.wasm for video encoding and fallback processing
- HTML5 video element for playback
- Web Audio API for optional audio processing and export
- Lucide icons

Use browser-based processing wherever possible.

Do not require a paid API key.
Do not require a backend for basic functionality.
Do not upload user images or videos to an external server.
Keep user media local to the browser.

Use a modular architecture with reusable components and clean code.

## 3. Website design

Create a visually stunning, premium dark creative studio.

Design inspiration:
- Professional video editing software
- Digital art applications
- Futuristic creative coding tools
- Terminal aesthetics
- RGB glitch graphics
- Cinematic ASCII portraits

Color palette:
- Background: near-black
- Main panels: charcoal black
- Text: white and soft gray
- Accent: electric red, violet, cyan, and RGB gradients
- Borders: subtle dark gray

Avoid excessive neon colors everywhere. Use accents carefully.

Use smooth animations, subtle glow effects, clean typography, and polished micro-interactions.

The website must be responsive and work on desktop, tablet, and mobile.

## 4. Main application layout

Create a professional editor interface.

### Top navigation

Include:

- ASCII MOTION STUDIO logo
- Home
- Studio
- Explore presets
- Documentation
- Theme toggle
- Export button

Display a small status indicator:
"LOCAL PROCESSING"

### Left sidebar: Media and tools

Create sections:

1. Upload Media
2. Image Settings
3. Video Settings
4. Character Settings
5. Color Settings
6. Animation Effects
7. Presets

The sidebar should be collapsible.

### Center: Main preview canvas

This is the most important part of the website.

Display the generated ASCII art inside a large black preview area.

Requirements:

- Original image preview
- ASCII preview
- Before/after comparison
- Zoom in and out
- Fit to screen
- Fullscreen mode
- Checkerboard or black background options
- Real-time updates
- Smooth preview rendering

The ASCII preview must be generated from the actual uploaded media.

### Right sidebar: Effects and properties

Include adjustable controls for:

- Brightness
- Contrast
- Saturation
- Sharpness
- Gamma
- Character density
- Character spacing
- Font size
- Color intensity
- Background color
- Animation speed
- Effect intensity

Use sliders, toggles, dropdowns, and color pickers.

### Bottom timeline

Create a video editing timeline.

Include:

- Play button
- Pause button
- Stop button
- Loop toggle
- Current timestamp
- Total duration
- Scrub slider
- Playback speed
- Frame navigation
- Video progress
- Audio toggle when video contains audio

The timeline must synchronize with the original video and ASCII preview.

## 5. Upload system

Support drag-and-drop uploads.

Image formats:
- JPG
- JPEG
- PNG
- WEBP
- BMP

Video formats:
- MP4
- MOV
- WEBM

Create a beautiful upload screen with:

- Drag-and-drop zone
- Browse files button
- File type information
- Maximum file size information
- Upload progress or processing progress
- File preview
- Remove media button
- Replace media button

Handle unsupported files gracefully.

Do not crash when the user uploads a very large file.

Provide a clear error message when the browser cannot decode a particular video format.

## 6. ASCII rendering engine

Implement a real ASCII rendering engine.

Use Canvas and image pixel data.

For each image or video frame:

1. Read the original RGB pixel data.
2. Resize the frame to the selected ASCII width.
3. Correct the height based on the aspect ratio of text characters.
4. Calculate perceived brightness using:

   brightness = 0.299 × red + 0.587 × green + 0.114 × blue

5. Map brightness to an ASCII character.
6. Preserve the original RGB color for each character.
7. Render the characters on a black canvas.

Default character set:

$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`'. 

Use a configurable character set.

The darkest characters should represent dark pixels and the lightest characters should represent bright pixels.

Implement the following rendering modes:

- Colored ASCII
- Monochrome ASCII
- Grayscale ASCII
- RGB ASCII
- Green terminal ASCII
- Red terminal ASCII
- Blue terminal ASCII
- Custom color ASCII

Implement the renderer using an efficient approach.

Do not create thousands of individual DOM elements for every character.

Use Canvas rendering or another performant rendering strategy.

Use OffscreenCanvas and Web Workers when supported.

Keep the UI responsive during processing.

## 7. Image processing features

When a user uploads an image, immediately generate the ASCII preview.

Add these controls:

### Resolution
- Width: 60 to 300 characters
- Height calculated automatically
- Optional manual height
- Preview quality setting

### Character controls
- Character set selection
- Custom character set input
- Character density
- Character spacing
- Font size
- Font family
- Bold characters toggle

### Image adjustments
- Brightness
- Contrast
- Saturation
- Gamma
- Sharpness
- Invert brightness
- Edge detection

### Color controls
- Original RGB colors
- Monochrome
- Grayscale
- RGB gradient
- Custom gradient
- Color intensity
- Background color

All controls must update the actual ASCII preview.

## 8. Video-to-ASCII animation engine

This is a critical feature.

When a user uploads a video, convert every frame into ASCII art.

The ASCII animation must preserve the original motion.

Requirements:

- Play the original video and ASCII video in sync.
- Convert video frames into ASCII in real time or through a frame-processing pipeline.
- Preserve frame timing.
- Preserve aspect ratio.
- Support playback speeds: 0.25x, 0.5x, 1x, 1.5x, and 2x.
- Support looping.
- Support seeking.
- Support pause and resume.
- Support frame-by-frame navigation.
- Display processing progress.
- Handle videos with different frame rates.

Do not simply convert one frame and animate the characters randomly.

The animation must follow the actual uploaded video.

Use HTMLVideoElement, requestVideoFrameCallback where available, Canvas, and Web Workers.

Use frame caching where appropriate.

Do not process every frame at full resolution if it would cause severe performance problems.

Implement adaptive quality:
- Low quality for real-time preview
- Medium quality for normal editing
- High quality for export

For long videos, use chunked processing and show progress.

## 9. Animated visual effects

Create a professional effects panel.

Every effect must be implemented and adjustable.

### RGB effects

1. RGB Split
2. Chromatic Aberration
3. RGB Glow
4. Color Shift
5. Neon RGB
6. Color Wave

### Digital effects

1. Glitch
2. Digital Noise
3. Scanlines
4. VHS Distortion
5. Pixel Flicker
6. Signal Interference
7. Datamosh-inspired distortion

### Motion effects

1. Wave Distortion
2. Ripple
3. Zoom Pulse
4. Character Flow
5. Camera Shake
6. Horizontal Drift
7. Vertical Drift

### Artistic effects

1. Matrix Rain
2. Typewriter Reveal
3. ASCII Dissolve
4. Particle Transition
5. Edge Glow
6. Digital Fire
7. Cyberpunk Terminal

For each effect, provide:

- Enable/disable toggle
- Intensity slider
- Speed slider
- Color controls where relevant
- Reset button

Effects should work on both images and videos.

For static images, animated effects should produce a continuously animated preview.

For videos, effects should be synchronized with the video frames.

## 10. Animation presets

Create at least 12 professional presets:

1. Viral RGB Portrait
2. Cyberpunk Glitch
3. Matrix Terminal
4. Retro VHS
5. Neon Dream
6. Digital Rain
7. Monochrome Film
8. Red Terminal
9. Blue Cyber
10. RGB Explosion
11. Cinematic ASCII
12. Hacker Mode

Each preset must configure actual rendering and effect settings.

Provide a preset gallery with visual preview thumbnails.

Users should be able to save their own custom presets locally.

## 11. Export system

Users must be able to export their artwork.

### Image export

Support:

- PNG
- JPG
- HTML
- TXT

PNG export must render the actual ASCII art at the selected resolution.

HTML export must contain colored characters and a black background.

TXT export should contain the character grid.

### Video export

Support:

- MP4 when the browser and encoding pipeline support it
- WebM as a reliable browser-native fallback
- GIF

Video export must preserve the animation.

Requirements:

- Export resolution settings
- Frame rate settings
- Duration settings
- Quality settings
- Progress bar
- Cancel export
- Download completed file

Use WebCodecs where supported.

Use FFmpeg.wasm for encoding and format conversion when needed.

Do not fake MP4 support by saving a WebM file with an MP4 extension.

Do not silently remove audio.

If audio cannot be preserved in a particular export format, clearly inform the user.

For GIF export, provide frame-rate and palette options.

For video export, render the ASCII frames to a canvas and record or encode the result.

Ensure the exported video plays correctly in common media players.

## 12. Instagram Reels mode

Create a special vertical video mode.

Preset:
- 9:16 aspect ratio
- 1080 × 1920 output
- 30 FPS
- Black background
- Colorful ASCII
- Cinematic RGB effects

Add optional overlays:

- ASCII MOTION STUDIO watermark
- Custom title
- Username
- Animated intro
- Outro
- Progress bar
- Custom text

Allow users to export vertical ASCII videos suitable for Instagram Reels, TikTok, and YouTube Shorts.

The final video must contain the actual animated ASCII art, not a screenshot of the editor interface.

## 13. Before and after comparison

Create a comparison mode.

Users should be able to:

- View original image
- View ASCII output
- Drag a comparison slider
- Toggle between original and ASCII
- Compare video playback

Make the comparison smooth and visually impressive.

## 14. Performance optimization

Performance is extremely important.

Implement:

- Web Workers
- Frame caching
- Adaptive preview resolution
- Efficient Canvas drawing
- Debounced slider updates
- Memory cleanup
- Object URL cleanup
- Video frame cleanup
- Lazy loading
- Chunked video processing

Do not freeze the interface during video conversion.

If the uploaded video is too large, show a useful warning and offer a lower-resolution preview.

Provide an option to reduce the ASCII width automatically.

## 15. Privacy and security

All media processing should happen locally in the browser.

Do not upload user media to external services.

Do not use AI APIs for image or video conversion.

Do not store user media permanently.

Allow users to clear the project and delete temporary data.

Use safe file handling and avoid unsafe HTML injection.

## 16. Additional creative features

Add:

- Randomize effect settings
- Reset all controls
- Save project settings
- Load project settings
- Copy ASCII text
- Download current frame
- Fullscreen preview
- Hide editor panels
- Keyboard shortcuts
- Undo and redo for editing settings
- Recent presets
- Processing history
- Custom color palette editor

Add a beautiful welcome screen with example ASCII artwork.

Provide sample media or generated demo assets that users can try without uploading anything.

## 17. UI animations

Use subtle, professional transitions.

Include:

- Smooth sidebar opening
- Animated upload area
- Preview fade-in
- Glitch transition between presets
- Smooth slider updates
- Animated export progress
- Loading skeletons
- Processing status indicators

Avoid excessive animation that makes the editor difficult to use.

## 18. Code architecture

Organize the project into reusable modules.

Suggested structure:

src/
  components/
    Navbar.tsx
    UploadPanel.tsx
    PreviewCanvas.tsx
    Timeline.tsx
    EffectsPanel.tsx
    SettingsPanel.tsx
    ExportPanel.tsx
    PresetGallery.tsx

  engine/
    asciiRenderer.ts
    imageProcessor.ts
    videoProcessor.ts
    effectsEngine.ts
    colorEngine.ts
    exportEngine.ts

  workers/
    asciiWorker.ts
    videoWorker.ts

  hooks/
    useMedia.ts
    useAsciiRenderer.ts
    useVideoPlayback.ts

  presets/
    presets.ts

  utils/
    fileUtils.ts
    canvasUtils.ts
    performanceUtils.ts

  types/
    index.ts

  App.tsx
  main.tsx

You may improve this structure if necessary.

## 19. Development requirements

Build the actual application.

Do not stop after generating a design or planning document.

Do not create a static mockup.

Do not leave TODO comments for core features.

Do not use fake video previews.

Do not make buttons that do nothing.

Do not claim an export succeeded unless a real file was generated.

Implement the image conversion first, then video playback, effects, and export.

Test each feature before moving to the next.

If a browser API is unavailable, implement a fallback or clearly explain the limitation.

Use clean TypeScript and avoid unnecessary dependencies.

## 20. Final result

Deliver a complete, working ASCII Motion Studio website.

The user should be able to upload a photograph and instantly see a colorful ASCII portrait.

The user should be able to upload a video and watch the video transformed into animated ASCII art.

The user should be able to apply RGB effects, glitch effects, motion effects, and artistic presets.

The user should be able to export their finished artwork as PNG, HTML, GIF, or video.

The website should look like a premium creative application suitable for showcasing as a professional portfolio project.

Start by creating the complete project structure, then implement and test the application.

Make all important decisions yourself without asking me unnecessary questions.

Prioritize a beautiful interface, genuine functionality, smooth performance, and a working end-to-end experience.