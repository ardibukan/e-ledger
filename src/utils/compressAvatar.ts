export const MAX_AVATAR_SIZE = 1 * 1024 * 1024; // 2 MB

export const compressAvatar = async (file: File): Promise<File> => {
  if (file.size <= MAX_AVATAR_SIZE) return file;

  const image = new Image();
  const objectUrl = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Gagal membaca gambar.'));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    const maxDimension = 1600;

    const scale = Math.min(
      1,
      maxDimension / Math.max(image.width, image.height)
    );

    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Gagal memproses gambar.');

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let quality = 0.85;
    let blob: Blob | null = null;

    while (quality >= 0.3) {
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      );

      if (blob && blob.size <= MAX_AVATAR_SIZE) break;
      quality -= 0.1;
    }

    if (!blob || blob.size > MAX_AVATAR_SIZE) {
      throw new Error('Ukuran foto masih melebihi 2 MB setelah kompresi.');
    }

    return new File(
      [blob],
      `${file.name.replace(/\.[^.]+$/, '')}.jpg`,
      {
        type: 'image/jpeg',
        lastModified: Date.now(),
      }
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};