// Which capture route a body gets. Pure functions: no process, no spawn, so the
// decision can be tested and reviewed on its own.
//
// Routes:
//   gphoto2          libgphoto2 through the gphoto2 command line (Linux, macOS)
//   digicamcontrol   digiCamControl on Windows, which speaks the Nikon and Canon
//                    vendor protocols over the system USB driver
//   folder           a watched folder, fed by a tethering app, a capture card or
//                    a camera's own auto-save
//   testpattern      a generated frame, for a booth with no camera attached yet

export const VENDORS = {
  '04b0': { name: 'Nikon', tetherable: true },
  '04a9': { name: 'Canon', tetherable: true },
  '054c': { name: 'Sony', tetherable: true },
  '04cb': { name: 'Fujifilm', tetherable: false },
  '04da': { name: 'Panasonic', tetherable: true },
  '07b4': { name: 'Olympus', tetherable: true },
  '04e8': { name: 'Samsung', tetherable: false },
  '2207': { name: 'DJI', tetherable: false }
};

// "USB\VID_04B0&PID_0434\6&1A2B3C4D&0&0000" -> { vendorId: '04b0', productId: '0434' }
export function parseUsbId(deviceId) {
  if (typeof deviceId !== 'string') return null;
  const match = deviceId.match(/VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})/);
  if (!match) return null;
  return { vendorId: match[1].toLowerCase(), productId: match[2].toLowerCase() };
}

export function vendorFor(device) {
  if (!device?.vendorId) return null;
  return VENDORS[device.vendorId] ?? null;
}

// Decide the route for one device on one platform.
// tools: { gphoto2: boolean, digicamcontrol: boolean }
export function chooseRoute({ platform, device, tools = {} }) {
  const vendor = vendorFor(device);
  const isWindows = platform === 'win32';

  if (!isWindows) {
    if (tools.gphoto2) {
      return {
        route: 'gphoto2',
        ready: true,
        reason: `${vendor ? vendor.name : 'Body'} on ${platformLabel(platform)} is captured through libgphoto2.`
      };
    }
    return {
      route: 'gphoto2',
      ready: false,
      install: 'gphoto2',
      reason: 'libgphoto2 is not installed, so the camera cannot be reached yet.',
      installHint: 'Install gphoto2 with your package manager (for example: sudo apt install gphoto2).'
    };
  }

  // Windows.
  if (vendor && vendor.tetherable) {
    if (tools.digicamcontrol) {
      return {
        route: 'digicamcontrol',
        ready: true,
        reason: `${vendor.name} body on Windows is captured through digiCamControl.`
      };
    }
    return {
      route: 'digicamcontrol',
      ready: false,
      install: 'digicamcontrol',
      reason: `${vendor.name} body on Windows needs digiCamControl, which is not installed yet.`,
      installHint: 'Download digiCamControl from its GitHub releases page and point BoothLab at CameraControl.exe.'
    };
  }

  if (vendor && !vendor.tetherable) {
    return {
      route: 'folder',
      ready: true,
      reason: `${vendor.name} bodies have no free tethering driver on Windows, so use a folder source fed by HDMI capture or the camera maker's auto-save.`
    };
  }

  return {
    route: 'folder',
    ready: true,
    reason: 'This body is not in the known list, so it gets the folder route rather than a guess. Feed the folder from a tethering app or a capture card.'
  };
}

export function platformLabel(platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

// The source list the capture screen shows: every detected body, the folder
// source, and the generated source. Folder and test pattern are always offered.
export function buildSources({ platform, devices = [], tools = {} }) {
  const sources = devices.map((device, index) => {
    const decision = chooseRoute({ platform, device, tools });
    return {
      id: `device-${index}`,
      kind: 'device',
      label: device.name || device.model || 'Camera',
      detail: decision.reason,
      route: decision.route,
      ready: decision.ready,
      install: decision.install ?? null,
      installHint: decision.installHint ?? null,
      device
    };
  });

  sources.push({
    id: 'folder',
    kind: 'folder',
    label: 'Watched folder',
    detail: 'Takes the newest image that appears in a folder. Use it with a tethering app, a capture card or camera auto-save.',
    route: 'folder',
    ready: true
  });

  sources.push({
    id: 'testpattern',
    kind: 'testpattern',
    label: 'Generated frame (no camera)',
    detail: 'Produces a frame from the bundled test images so the capture path can be used and tested without a camera.',
    route: 'testpattern',
    ready: true
  });

  return sources;
}
