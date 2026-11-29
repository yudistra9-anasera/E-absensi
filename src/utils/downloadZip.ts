/**
 * Helper to download the production deployment ZIP package (eabsensi-dashboard-dist.zip)
 * directly to the user's local Downloads folder.
 */
export async function downloadDeploymentZip(): Promise<boolean> {
  try {
    const res = await fetch('/eabsensi-dashboard-dist.zip');
    if (!res.ok) {
      throw new Error(`HTTP error ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'eabsensi-dashboard-dist.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (err) {
    console.warn('Direct blob download fallback:', err);
    const link = document.createElement('a');
    link.href = '/eabsensi-dashboard-dist.zip';
    link.download = 'eabsensi-dashboard-dist.zip';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return false;
  }
}
