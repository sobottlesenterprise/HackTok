import * as VideoThumbnails from 'expo-video-thumbnails';

/** A JPEG still from one second into the video, as a local file URI. */
export async function videoThumbnail(videoUri: string): Promise<string> {
  const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, { time: 1000, quality: 0.7 });
  return uri;
}
