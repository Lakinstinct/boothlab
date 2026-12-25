// Which capture route a body gets, and in what order. Pure functions: no
// process, no spawn, so the chain can be reviewed and tested on its own.
//
// The chain, in order:
//   1. libgphoto2   PTP through the bundled libgphoto2 build (gphoto2 binary)
//   2. wpd          Windows Portable Devices / WIA, for a body that only
//                   presents itself as a device
//   3. webcam       any video input, including a capture card, labelled as the
//                   lower-quality path
// Two utility sources sit beside the chain: a watched folder (HDMI capture or
// camera auto-save) and a generated frame for a machine with no camera.

export const ROUTE_CHAIN = ['libgphoto2', 'wpd', 'webcam'];

export const VENDORS = {
  '04b0': { name: 'Nikon', ptp: true },
  '04a9': { name: 'Canon', ptp: true },
  '054c': { name: 'Sony', ptp: true },
  '04cb': { name: 'Fujifilm', ptp: true, winusbOnWindows: true },
  '04da': { name: 'Panasonic', ptp: true },
  '07b4': { name: 'Olympus', ptp: true },
  '04e8': { name: 'Samsung', ptp: false },
  '2207': { name: 'DJI', ptp: false }
};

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

export function platformLabel(platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

// tools: { libgphoto2: boolean, wpd: boolean, webcam: boolean }
//   libgphoto2  the bundled gphoto2 binary is present and runnable
//   wpd         Windows Portable Devices is available (Windows only)
//   webcam      at least one video input is visible
export function chooseRoute({ platform, device, tools = {} }) {
  const vendor = vendorFor(device);
  const isWindows = platform === 'win32';
  const name = vendor ? vendor.name : 'This body';

  if (tools.libgphoto2) {
    if (isWindows && vendor?.winusbOnWindows) {
      return {
        route: 'libgphoto2',
        step: 1,
        ready: false,
        reason: `${name} on Windows needs its USB driver replaced with WinUSB before libgphoto2 can reach it.`,
        installHint: 'Use the bundled WinUSB driver swap, then reconnect the body. Until then the webcam route is the fallback.'
      };
    }
    return {
      route: 'libgphoto2',
      step: 1,
      ready: true,
      reason: `${vendor ? name : 'Body'} over PTP through the bundled libgphoto2.`
    };
  }

  if (isWindows && tools.wpd) {
    return {
      route: 'wpd',
      step: 2,
      ready: true,
      reason: `${vendor ? name : 'Body'} through Windows Portable Devices, because libgphoto2 is not present.`
    };
  }

  if (tools.webcam) {
    return {
      route: 'webcam',
      step: 3,
      ready: true,
      reason: 'No tethering route is available, so this uses a video input. Lower quality: no full-resolution still and no exposure control.'
    };
  }

  return {
    route: 'folder',
    step: 0,
    ready: false,
    reason: 'No tethering route and no video input, so feed a watched folder from a tethering app or a capture card.',
    installHint: 'Set a folder to watch in capture settings.'
  };
}

// The chain as one line, for the capture screen.
export function describeChain() {
  return 'libgphoto2 over PTP, then Windows Portable Devices, then any video input as the lower-quality path.';
}

export function buildSources({ platform, devices = [], tools = {}, webcams = [] }) {
  const sources = devices.map((device, index) => {
    const decision = chooseRoute({ platform, device, tools });
    return {
      id: `device-${index}`,
      kind: 'device',
      label: device.name || device.model || 'Camera',
      detail: decision.reason,
      route: decision.route,
      step: decision.step,
      ready: decision.ready,
      installHint: decision.installHint ?? null,
      device
    };
  });

  if (webcams.length > 0 || tools.webcam) {
    sources.push({
      id: 'webcam',
      kind: 'webcam',
      label: webcams[0]?.label || 'Video input',
      detail: 'A webcam or capture card through the operating system video input. Lower quality than a tethered body: no full-resolution still and no exposure control.',
      route: 'webcam',
      step: 3,
      ready: true
    });
  }

  sources.push({
    id: 'folder',
    kind: 'folder',
    label: 'Watched folder',
    detail: 'Takes the newest image that appears in a folder. Use it with a tethering app, a capture card or camera auto-save.',
    route: 'folder',
    step: 0,
    ready: true
  });

  sources.push({
    id: 'testpattern',
    kind: 'testpattern',
    label: 'Generated frame (no camera)',
    detail: 'Produces a frame from the bundled test images so the capture path can be used and tested without a camera.',
    route: 'testpattern',
    step: 0,
    ready: true
  });

  return sources;
}
