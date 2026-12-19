export * from './sceneTextures';
export * from './deviceRig';
export * from './packetRig';

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function toneToHex(tone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose'): number {
  switch (tone) {
    case 'emerald':
      return 0x059669;
    case 'violet':
      return 0x6366f1;
    case 'sky':
      return 0x0066ff;
    case 'teal':
      return 0x0891b2;
    case 'amber':
      return 0xd97706;
    case 'rose':
      return 0xe11d48;
  }
}
