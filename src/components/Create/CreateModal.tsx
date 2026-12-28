import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Camera,
  Music2,
  RefreshCw,
  Zap,
  Clock,
  Sparkles,
  Upload,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  FileText,
  Lock,
  Globe,
  Users,
  Layers,
  ZoomIn,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadMediaToStorage } from '../../services/storageService';
import exploreBanner from '../../assets/images/fextok_explore_banner_1793478781984.jpg';

type VideoQualityPreset = '480p' | '720p' | '1080p';

const QUALITY_DIMENSIONS: Record<VideoQualityPreset, { width: number; height: number; bitrate: number }> = {
  '480p': { width: 854, height: 480, bitrate: 1_200_000 },
  '720p': { width: 1280, height: 720, bitrate: 2_500_000 },
  '1080p': { width: 1920, height: 1080, bitrate: 4_500_000 },
};

interface ExtendedCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
}

export const CreateModal: React.FC = () => {
  const { setCurrentTab, addNewVideo, showToast, currentUser, selectedSound, setSelectedSound } = useApp();

  const [createMode, setCreateMode] = useState<'video' | 'photo' | 'thought'>('video');
  const [isRecording, setIsRecording] = useState(false);
  const [isPreparingRecorder, setIsPreparingRecorder] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [timerDuration, setTimerDuration] = useState<number>(15);
  const [activeSpeed, setActiveSpeed] = useState<string>('1x');
  const [activeFilter, setActiveFilter] = useState<string>('none');
  const [videoQuality, setVideoQuality] = useState<VideoQualityPreset>('720p');
  const [flashOn, setFlashOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [caption, setCaption] = useState('');
  const [thoughtText, setThoughtText] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'followers' | 'private'>('public');
  const [isReadyToPost, setIsReadyToPost] = useState(false);
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState<string | null>(null);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [selectedMediaFiles, setSelectedMediaFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacingMode, setCameraFacingMode] =
    useState<'user' | 'environment'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializingCamera, setIsInitializingCamera] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraPreviewRef = useRef<HTMLVideoElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const recordIntervalRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const previewUrlRef = useRef<string | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const permissionRequestedRef = useRef(false);

  const syncTrackCapabilities = useCallback((stream: MediaStream | null) => {
    const videoTrack = stream?.getVideoTracks()[0];
    if (!videoTrack || typeof videoTrack.getCapabilities !== 'function') {
      setTorchSupported(false);
      setFlashOn(false);
      setZoomRange(null);
      setZoomValue(1);
      return;
    }

    try {
      const caps = videoTrack.getCapabilities() as ExtendedCapabilities;
      setTorchSupported(Boolean(caps.torch));
      setFlashOn(false);
      if (caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
        setZoomRange({
          min: caps.zoom.min,
          max: caps.zoom.max,
          step: caps.zoom.step || 0.1,
        });
        const settings = videoTrack.getSettings() as MediaTrackSettings & { zoom?: number };
        setZoomValue(settings.zoom ?? caps.zoom.min ?? 1);
      } else {
        setZoomRange(null);
        setZoomValue(1);
      }
    } catch {
      setTorchSupported(false);
      setFlashOn(false);
      setZoomRange(null);
      setZoomValue(1);
    }
  }, []);

  const stopAllCameraTracks = useCallback(() => {
    if (recordIntervalRef.current !== null) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // Tracks are explicitly stopped below.
      }
      mediaRecorderRef.current = null;
    }

    const stream = cameraStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (cameraPreviewRef.current) {
      cameraPreviewRef.current.pause();
      cameraPreviewRef.current.srcObject = null;
    }

    setCameraStream(null);
    setFlashOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setIsRecording(false);
    setIsPreparingRecorder(false);
  }, []);

  const startCameraPreview = useCallback(
    async (
      facingMode: 'user' | 'environment' = cameraFacingMode,
      quality: VideoQualityPreset = videoQuality,
      includeAudio = true,
    ): Promise<MediaStream | null> => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        const message = 'الكاميرا تتطلب اتصالاً آمناً HTTPS ومتصفحاً يدعم الوصول إلى الكاميرا.';
        setCameraError(message);
        return null;
      }

      const existing = cameraStreamRef.current;
      const existingVideo = existing?.getVideoTracks()[0];
      const existingAudio = existing?.getAudioTracks()[0];
      const dim = QUALITY_DIMENSIONS[quality];

      // Reuse active stream if facing mode matches and audio requirement is already met.
      if (
        existing &&
        existingVideo &&
        existingVideo.readyState === 'live' &&
        (!includeAudio || (existingAudio && existingAudio.readyState === 'live'))
      ) {
        const currentFacing = existingVideo.getSettings().facingMode;
        if (!currentFacing || currentFacing === facingMode) {
          return existing;
        }
      }

      setIsInitializingCamera(true);
      try {
        // Keep existing audio track when only flipping/changing video camera to avoid re-prompting mic permission.
        const reusableAudioTrack =
          existingAudio && existingAudio.readyState === 'live' ? existingAudio : null;

        let newStream: MediaStream;
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: dim.width },
              height: { ideal: dim.height },
            },
            audio:
              includeAudio && !reusableAudioTrack
                ? {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                  }
                : false,
          });
        } catch (err) {
          // If microphone permission failed or mic is busy, gracefully retry video-only preview once.
          if (includeAudio && !reusableAudioTrack && !permissionRequestedRef.current) {
            newStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: facingMode },
                width: { ideal: dim.width },
                height: { ideal: dim.height },
              },
              audio: false,
            });
            showToast('تم تشغيل الكاميرا بدون ميكروفون. اسمح بالميكروفون لتسجيل الصوت.');
          } else {
            throw err;
          }
        }

        permissionRequestedRef.current = true;
        const newVideoTrack = newStream.getVideoTracks()[0];
        if (!newVideoTrack) {
          newStream.getTracks().forEach((t) => t.stop());
          throw new Error('NO_VIDEO_TRACK');
        }

        if (reusableAudioTrack) {
          newStream.addTrack(reusableAudioTrack);
        }

        // Stop only old video tracks (or old audio tracks if we acquired a fresh audio track).
        if (existing) {
          existing.getTracks().forEach((track) => {
            if (track !== reusableAudioTrack) track.stop();
          });
        }

        cameraStreamRef.current = newStream;
        setCameraStream(newStream);
        setCameraFacingMode(facingMode);
        setCameraError(null);
        syncTrackCapabilities(newStream);
        return newStream;
      } catch (error) {
        const name = error instanceof Error ? error.name : '';
        const message =
          name === 'NotAllowedError'
            ? 'تم رفض إذن الكاميرا أو الميكروفون. اسمح للمتصفح باستخدامهما من إعدادات الموقع.'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'لم يتم العثور على كاميرا مناسبة في هذا الجهاز.'
              : name === 'NotReadableError'
                ? 'الكاميرا مشغولة بتطبيق آخر. أغلق التطبيقات التي تستخدمها ثم أعد المحاولة.'
                : name === 'SecurityError'
                  ? 'المتصفح منع الكاميرا. تحقق من HTTPS وأذونات الموقع.'
                  : 'تعذر تشغيل الكاميرا. تحقق من الأذونات وأن الكاميرا غير مستخدمة.';
        console.error('[Tok Fxe Camera] Preview start failed:', error);
        setCameraError(message);
        return null;
      } finally {
        setIsInitializingCamera(false);
      }
    },
    [cameraFacingMode, videoQuality, showToast, syncTrackCapabilities],
  );

  // Start live camera preview immediately when entering video/photo create mode (requesting permissions once).
  useEffect(() => {
    if (createMode === 'thought' || isReadyToPost) {
      return;
    }

    if (!cameraStreamRef.current) {
      void startCameraPreview('environment', videoQuality, true);
    }
  }, [createMode, isReadyToPost, startCameraPreview, videoQuality]);

  // Bind cameraStreamRef to video preview element safely.
  useEffect(() => {
    const video = cameraPreviewRef.current;
    if (!video || !cameraStream) return;

    video.srcObject = cameraStream;
    void video.play().catch((error) => {
      console.warn('[Tok Fxe Camera] Preview playback failed:', error);
    });

    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [cameraStream, createMode, isReadyToPost]);

  // Guaranteed cleanup on unmount.
  useEffect(() => {
    return () => {
      stopAllCameraTracks();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [stopAllCameraTracks]);

  const handleFlipCamera = async () => {
    if (isRecording) {
      showToast('أوقف التسجيل أولاً قبل تبديل الكاميرا.');
      return;
    }
    const nextFacing = cameraFacingMode === 'environment' ? 'user' : 'environment';
    const currentVideo = cameraStreamRef.current?.getVideoTracks()[0];
    const currentAudio = cameraStreamRef.current?.getAudioTracks()[0];

    setIsInitializingCamera(true);
    try {
      const dim = QUALITY_DIMENSIONS[videoQuality];
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: nextFacing },
          width: { ideal: dim.width },
          height: { ideal: dim.height },
        },
        audio: false,
      }).catch(() =>
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: dim.width },
            height: { ideal: dim.height },
          },
          audio: false,
        }),
      );

      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) {
        nextStream.getTracks().forEach((t) => t.stop());
        throw new Error('NO_VIDEO_TRACK');
      }

      if (currentAudio && currentAudio.readyState === 'live') {
        nextStream.addTrack(currentAudio);
      }
      currentVideo?.stop();

      cameraStreamRef.current = nextStream;
      setCameraStream(nextStream);
      setCameraFacingMode(nextFacing);
      setCameraError(null);
      syncTrackCapabilities(nextStream);
      showToast(nextFacing === 'environment' ? 'الكاميرا الخلفية نشطة' : 'الكاميرا الأمامية نشطة');
    } catch {
      showToast('تعذر التبديل إلى الكاميرا الأخرى على هذا الجهاز.');
    } finally {
      setIsInitializingCamera(false);
    }
  };

  const handleToggleFlash = async () => {
    const videoTrack = cameraStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack || !torchSupported) {
      showToast('الفلاش غير مدعوم على هذه الكاميرا.');
      return;
    }

    const nextFlash = !flashOn;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: nextFlash } as MediaTrackConstraintSet],
      });
      setFlashOn(nextFlash);
      showToast(nextFlash ? 'تم تشغيل الفلاش ⚡' : 'تم إطفاء الفلاش');
    } catch {
      setFlashOn(false);
      setTorchSupported(false);
      showToast('جهازك لا يدعم التحكم في الفلاش عبر المتصفح.');
    }
  };

  const handleChangeQuality = async (nextQuality: VideoQualityPreset) => {
    if (isRecording) {
      showToast('لا يمكن تغيير الجودة أثناء التسجيل.');
      return;
    }
    setVideoQuality(nextQuality);
    const videoTrack = cameraStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack) return;

    const dim = QUALITY_DIMENSIONS[nextQuality];
    try {
      await videoTrack.applyConstraints({
        width: { ideal: dim.width },
        height: { ideal: dim.height },
      });
      syncTrackCapabilities(cameraStreamRef.current);
      showToast(`جودة الفيديو: ${nextQuality}`);
    } catch {
      showToast(`تم ضبط الجودة المستهدفة إلى ${nextQuality}`);
    }
  };

  const handleZoomChange = async (nextZoom: number) => {
    const videoTrack = cameraStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack || !zoomRange) return;
    const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, nextZoom));
    setZoomValue(clamped);
    try {
      await videoTrack.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      });
    } catch {
      // Ignore transient hardware zoom constraints errors
    }
  };

  const capturePhoto = () => {
    const video = cameraPreviewRef.current;

    if (!video || !video.videoWidth || !video.videoHeight) {
      showToast('انتظر حتى تظهر معاينة الكاميرا ثم حاول التقاط الصورة.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext('2d');
    if (!context) {
      showToast('تعذر تجهيز الصورة. حاول مرة أخرى.');
      return;
    }

    if (cameraFacingMode === 'user') {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          showToast('تعذر حفظ الصورة الملتقطة.');
          return;
        }

        const photoFile = new File([blob], `tokfxe-${Date.now()}.jpg`, {
          type: blob.type || 'image/jpeg',
        });
        const photoUrl = URL.createObjectURL(photoFile);
        setSelectedMediaFiles([photoFile]);
        setUploadedPhotos([photoUrl]);
        setUploadedMediaUrl(photoUrl);
        setIsReadyToPost(true);
        stopAllCameraTracks();
        showToast('تم التقاط الصورة بنجاح. راجعها قبل النشر.');
      },
      'image/jpeg',
      0.92,
    );
  };

  const filterStyles: Record<string, string> = {
    none: 'filter-none',
    neon: 'contrast-125 saturate-150 hue-rotate-15',
    sunset: 'sepia-40 contrast-110 saturate-125 hue-rotate-340',
    cyber: 'contrast-130 saturate-200 hue-rotate-180',
    mono: 'grayscale contrast-125',
  };

  const stopRecording = () => {
    if (recordIntervalRef.current !== null) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
      return;
    }

    setIsRecording(false);
    setIsPreparingRecorder(false);
  };

  const startRecording = async (): Promise<void> => {
    if (isRecording || isPreparingRecorder || mediaRecorderRef.current?.state === 'recording') return;

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      const message = 'تسجيل الفيديو يتطلب HTTPS ومتصفحاً يدعم الكاميرا والميكروفون.';
      setCameraError(message);
      showToast(message);
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      showToast('تسجيل الفيديو غير مدعوم في هذا المتصفح. يمكنك تحميل فيديو من جهازك بدلاً من ذلك.');
      return;
    }

    setIsPreparingRecorder(true);

    try {
      // Reuse active MediaStream without re-requesting permissions unnecessarily.
      let stream = cameraStreamRef.current;
      const hasLiveVideo = Boolean(stream?.getVideoTracks().some((t) => t.readyState === 'live'));
      if (!stream || !hasLiveVideo) {
        stream = await startCameraPreview(cameraFacingMode, videoQuality, true);
      }

      if (!stream || !stream.getVideoTracks().length) {
        throw new Error('VIDEO_TRACK_MISSING');
      }

      const supportedMimeType = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ].find((mimeType) => MediaRecorder.isTypeSupported(mimeType));

      const bitrate = QUALITY_DIMENSIONS[videoQuality].bitrate;
      const recorder = new MediaRecorder(
        stream,
        supportedMimeType
          ? { mimeType: supportedMimeType, videoBitsPerSecond: bitrate }
          : undefined,
      );

      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      setCameraError(null);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) recordedChunksRef.current.push(event.data);
      };

      recorder.onstart = () => {
        // Show "جارٍ التسجيل" ONLY once MediaRecorder actually starts recording.
        setIsPreparingRecorder(false);
        setIsRecording(true);
        setRecordProgress(0);

        const startedAt = Date.now();
        const durationMs = timerDuration * 1000;
        recordIntervalRef.current = window.setInterval(() => {
          const progress = Math.min(100, ((Date.now() - startedAt) / durationMs) * 100);
          setRecordProgress(progress);
          if (progress >= 100) stopRecording();
        }, 100);
      };

      recorder.onerror = () => {
        setIsPreparingRecorder(false);
        setIsRecording(false);
        showToast('حدث خطأ أثناء تسجيل الفيديو. حاول مرة أخرى أو حمّل ملفاً من جهازك.');
        if (recorder.state !== 'inactive') recorder.stop();
      };

      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        const mimeType = recorder.mimeType || chunks[0]?.type || 'video/webm';
        const blob = new Blob(chunks, { type: mimeType });

        if (recordIntervalRef.current !== null) {
          window.clearInterval(recordIntervalRef.current);
          recordIntervalRef.current = null;
        }

        mediaRecorderRef.current = null;
        setIsRecording(false);
        setIsPreparingRecorder(false);

        if (blob.size < 512) {
          showToast('لم يتم التقاط فيديو صالح. تحقق من أذونات الكاميرا ثم أعد المحاولة.');
          setRecordProgress(0);
          return;
        }

        const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `tokfxe-recording-${Date.now()}.${extension}`, {
          type: mimeType,
        });
        const previewUrl = URL.createObjectURL(blob);

        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = previewUrl;

        stopAllCameraTracks();
        setSelectedMediaFiles([file]);
        setUploadedPhotos([]);
        setUploadedMediaUrl(previewUrl);
        setRecordProgress(100);
        setIsReadyToPost(true);
        showToast('تم تسجيل الفيديو وحفظ معاينته. أضف الوصف ثم انشره.');
      };

      recorder.start(1000);
    } catch (error) {
      setIsPreparingRecorder(false);
      setIsRecording(false);
      mediaRecorderRef.current = null;

      const name = error instanceof Error ? error.name : '';
      const message =
        name === 'NotAllowedError'
          ? 'تم رفض إذن الكاميرا أو الميكروفون. اسمح باستخدامهما من إعدادات المتصفح.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'لم يتم العثور على كاميرا أو ميكروفون مناسب.'
            : name === 'NotReadableError'
              ? 'الكاميرا أو الميكروفون مستخدم من تطبيق آخر.'
              : 'تعذر بدء التسجيل. تحقق من أذونات الكاميرا والميكروفون ثم أعد المحاولة.';
      setCameraError(message);
      showToast(message);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      stopAllCameraTracks();
      const url = URL.createObjectURL(file);
      setSelectedMediaFiles([file]);
      setUploadedMediaUrl(url);
      setIsReadyToPost(true);
      showToast(`تم اختيار فيديو: ${file.name}`);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      stopAllCameraTracks();
      const allSelectedFiles = Array.from(files);
      const selectedFiles = allSelectedFiles.slice(0, 10);
      const urls = selectedFiles.map((file) => URL.createObjectURL(file));
      setSelectedMediaFiles(selectedFiles);
      setUploadedPhotos(urls);
      setUploadedMediaUrl(urls[0]);
      setIsReadyToPost(true);
      showToast(allSelectedFiles.length > 10
        ? `تم اختيار أول 10 صور فقط من أصل ${allSelectedFiles.length} 📸`
        : `تم اختيار ${urls.length} صور للألبوم 📸`);
    }
  };

  const handlePost = async () => {
    if (createMode === 'thought') {
      if (!thoughtText.trim()) {
        showToast('يرجى كتابة نص المنشور');
        return;
      }
      addNewVideo({
        caption: thoughtText,
        textContent: thoughtText,
        mediaType: 'text',
        posterUrl: exploreBanner,
        musicTitle: selectedSound?.title || 'خواطر نيون هادئة - Tok Fxe',
        musicAuthor: selectedSound?.author,
        hashtags: ['#TokFxe', '#خواطر', '#منشور'],
        privacy,
      });
      setSelectedSound(null);
      return;
    }

    if (createMode === 'photo') {
      if (uploadedPhotos.length === 0) {
        showToast('التقط صورة أو اختر صورة من جهازك قبل النشر.');
        return;
      }

      if (currentUser && selectedMediaFiles.length !== uploadedPhotos.length) {
        showToast('تعذر تجهيز ملفات الصور للنشر. أعد اختيار الصور.');
        return;
      }

      setIsUploading(true);
      try {
        const photoUrls = currentUser
          ? (await Promise.all(selectedMediaFiles.map((file) => uploadMediaToStorage(file, 'photos', currentUser.uid))))
              .map((result) => result.downloadUrl)
          : uploadedPhotos;

        addNewVideo({
          caption: caption || 'ألبوم صور جديد على Tok Fxe 📸✨ #TokFxe',
          mediaType: 'image',
          posterUrl: photoUrls[0],
          photos: photoUrls,
          musicTitle: selectedSound?.title || 'أجواء تصوير احترافي - Tok Fxe',
          musicAuthor: selectedSound?.author,
          hashtags: ['#TokFxe', '#تصوير', '#ألبوم_صور'],
          privacy,
        });
        setSelectedSound(null);
      } catch (error) {
        console.error('[Tok Fxe] Photo upload failed:', error);
        showToast('فشل رفع الصور. تحقق من الاتصال وإعدادات التخزين ثم أعد المحاولة.');
      } finally {
        setIsUploading(false);
      }
      return;
    }

    setIsUploading(true);
    try {
      const videoUrl =
        currentUser && selectedMediaFiles[0]
          ? (await uploadMediaToStorage(selectedMediaFiles[0], 'videos', currentUser.uid)).downloadUrl
          : uploadedMediaUrl || '';
      if (!videoUrl) {
        showToast('سجّل فيديو أو اختر ملفاً قبل النشر.');
        setIsUploading(false);
        return;
      }
      addNewVideo({
        caption: caption || 'مقطع جديد على Tok Fxe 🚀✨ #TokFxe',
        videoUrl,
        posterUrl: '/posters/fextok_cyber_city.jpg',
        musicTitle: selectedSound?.title || 'الصوت الأصلي - Tok Fxe',
        musicAuthor: selectedSound?.author,
        mediaType: 'video',
        hashtags: ['#TokFxe', '#ترند', '#إبداع'],
        privacy,
      });
      setSelectedSound(null);
    } catch (error) {
      console.error('[Tok Fxe] Video upload failed:', error);
      showToast('فشل رفع الفيديو. تحقق من الاتصال وإعدادات التخزين ثم أعد المحاولة.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleCloseCreate = () => {
    stopAllCameraTracks();
    setCurrentTab('feed');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between w-full h-full overflow-hidden select-none">
      {/* Viewfinder Canvas */}
      <div className={`relative w-full h-full overflow-hidden flex items-center justify-center ${filterStyles[activeFilter]}`}>
        {createMode === 'thought' ? (
          <div className="w-full h-full bg-gradient-to-br from-[#07090E] via-[#0E131F] to-[#1F293D] p-6 flex flex-col items-center justify-center text-center">
            <div className="max-w-xs w-full p-6 rounded-3xl bg-white/5 border border-white/10 backdrop-blur-md shadow-2xl space-y-4">
              <span className="text-xs text-[#00F2FE] font-bold block">مشاركة خاطرة أو فكرة ✍️</span>
              <textarea
                value={thoughtText}
                onChange={(e) => {
                  setThoughtText(e.target.value);
                  setIsReadyToPost(Boolean(e.target.value.trim()));
                }}
                placeholder="ما الذي يجول في خاطرك اليوم؟ شارك أفكارك مع مجتمع Tok Fxe..."
                rows={5}
                className="w-full bg-black/40 border border-white/15 rounded-2xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00F2FE] resize-none"
              />
            </div>
          </div>
        ) : uploadedMediaUrl ? (
          createMode === 'video' ? (
            <video
              ref={videoPreviewRef}
              src={uploadedMediaUrl}
              autoPlay
              loop
              playsInline
              controls
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="relative w-full h-full flex items-center justify-center bg-black">
              <img
                src={uploadedMediaUrl}
                alt="Selected preview"
                className="w-full h-full object-contain"
              />
              {uploadedPhotos.length > 1 && (
                <div className="absolute top-16 right-4 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-bold flex items-center gap-1.5 border border-white/20">
                  <Layers className="w-3.5 h-3.5 text-[#00F2FE]" />
                  <span>{uploadedPhotos.length} صور في الألبوم</span>
                </div>
              )}
            </div>
          )
        ) : cameraStream ? (
          <div className="relative w-full h-full bg-black">
            <video
              ref={cameraPreviewRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            {isRecording ? (
              <div className="absolute top-16 right-4 rounded-full bg-red-600/90 px-3 py-1 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>جارٍ التسجيل</span>
              </div>
            ) : (
              <div className="absolute top-16 right-4 rounded-full bg-black/60 px-3 py-1 text-xs text-white border border-white/20">
                <span className="text-emerald-400">●</span>{' '}
                {cameraFacingMode === 'environment' ? 'الكاميرا الخلفية' : 'الكاميرا الأمامية'} · {videoQuality}
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full h-full bg-radial from-[#121829] via-[#07090E] to-black flex flex-col items-center justify-center px-6 text-center">
            <div className="relative w-40 h-40 rounded-full border-2 border-dashed border-[#00F2FE]/40 flex items-center justify-center mb-4">
              <Film className="w-12 h-12 text-slate-400/70" />
            </div>
            <p className="max-w-xs text-xs text-slate-300 leading-relaxed">
              {isInitializingCamera
                ? 'جارٍ تشغيل معاينة الكاميرا...'
                : cameraError || 'اضغط لتشغيل الكاميرا أو اختر ملفاً من جهازك.'}
            </p>
            {!isInitializingCamera && (
              <button
                type="button"
                onClick={() => void startCameraPreview(cameraFacingMode, videoQuality, true)}
                className="mt-4 px-4 py-2 rounded-xl bg-neon-gradient text-white text-xs font-bold"
              >
                إعادة محاولة تشغيل الكاميرا
              </button>
            )}
          </div>
        )}

        {/* Top Header Overlay */}
        <div className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between z-20 bg-gradient-to-b from-black/80 to-transparent">
          <button
            type="button"
            onClick={handleCloseCreate}
            className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
            aria-label="إغلاق الكاميرا"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Quality Selector Pill in Video Mode */}
          {createMode === 'video' && !isReadyToPost && (
            <div className="flex items-center gap-1 bg-black/55 backdrop-blur-md border border-white/15 rounded-full p-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00F2FE] mr-1.5" />
              {(['480p', '720p', '1080p'] as VideoQualityPreset[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isRecording}
                  onClick={() => void handleChangeQuality(q)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                    videoQuality === q
                      ? 'bg-[#00F2FE] text-[#07090E]'
                      : 'text-slate-300 hover:text-white'
                  } disabled:opacity-40`}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {createMode !== 'video' && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-xs text-white font-bold">
              <Music2 className="w-3.5 h-3.5 text-[#00F2FE]" />
              <span>إنشاء محتوى Tok Fxe</span>
            </div>
          )}

          <div className="w-9" />
        </div>

        {/* Camera Tools Rail (Video & Photo preview) */}
        {(createMode === 'video' || createMode === 'photo') && !isReadyToPost && (
          <div className="absolute top-16 left-4 z-20 flex flex-col gap-3 bg-black/40 backdrop-blur-md p-2 rounded-2xl border border-white/10">
            <button
              type="button"
              onClick={() => void handleToggleFlash()}
              disabled={!torchSupported}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                !torchSupported
                  ? 'text-slate-500 opacity-45 cursor-not-allowed'
                  : flashOn
                    ? 'text-[#00F2FE] bg-[#00F2FE]/15'
                    : 'text-white hover:text-[#00F2FE] cursor-pointer'
              }`}
              title={torchSupported ? 'فلاش (Torch)' : 'الفلاش غير مدعوم على هذا الجهاز'}
            >
              <Zap className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleFlipCamera()}
              disabled={isRecording || isInitializingCamera}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:text-[#00F2FE] cursor-pointer disabled:opacity-40"
              title="تبديل الكاميرا (أمامية / خلفية)"
            >
              <RefreshCw className={`w-4 h-4 ${isInitializingCamera ? 'animate-spin' : ''}`} />
            </button>

            {createMode === 'video' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (isRecording) return;
                    const nextTimer = timerDuration === 15 ? 60 : timerDuration === 60 ? 180 : 15;
                    setTimerDuration(nextTimer);
                    showToast(`الحد الأقصى للتسجيل: ${nextTimer} ثانية`);
                  }}
                  disabled={isRecording}
                  className="w-9 h-9 rounded-full flex flex-col items-center justify-center text-white cursor-pointer disabled:opacity-40"
                  title="مدة الفيديو"
                >
                  <Clock className="w-4 h-4" />
                  <span className="text-[9px] font-mono mt-0.5">{timerDuration}s</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const filters = ['none', 'neon', 'sunset', 'cyber', 'mono'];
                    const nextIdx = (filters.indexOf(activeFilter) + 1) % filters.length;
                    setActiveFilter(filters[nextIdx]);
                    showToast(`فلتر المعاينة: ${filters[nextIdx]}`);
                  }}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:text-[#FE2C55] cursor-pointer"
                  title="الفلاتر"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Hardware Zoom Slider (only when device camera supports zoom) */}
        {zoomRange && !isReadyToPost && createMode !== 'thought' && (
          <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-black/55 backdrop-blur-md rounded-full px-3 py-1.5 border border-white/15">
            <ZoomIn className="w-3.5 h-3.5 text-[#00F2FE]" />
            <input
              type="range"
              min={zoomRange.min}
              max={zoomRange.max}
              step={zoomRange.step}
              value={zoomValue}
              onChange={(e) => void handleZoomChange(Number(e.target.value))}
              className="w-28 accent-[#00F2FE]"
              aria-label="التقريب"
            />
            <span className="text-[10px] font-mono text-white min-w-[28px]">
              {zoomValue.toFixed(1)}x
            </span>
          </div>
        )}

        {/* Speed Selector (in video mode) */}
        {createMode === 'video' && !isReadyToPost && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center bg-black/40 backdrop-blur-md rounded-full p-1 border border-white/10">
            {['0.5x', '1x', '2x'].map((spd) => (
              <button
                key={spd}
                type="button"
                disabled={isRecording}
                onClick={() => setActiveSpeed(spd)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeSpeed === spd
                    ? 'bg-white text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {spd}
              </button>
            ))}
          </div>
        )}

        {/* Progress Bar during actual recording */}
        {isRecording && (
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-800 z-30">
            <div
              className="h-full bg-[#FE2C55] transition-all"
              style={{ width: `${recordProgress}%` }}
            />
          </div>
        )}
      </div>

      {/* Mode Selector Tabs: فيديو | ألبوم صور | منشور نصي */}
      {!isReadyToPost && !isRecording && (
        <div className="bg-[#07090E]/90 border-t border-white/10 py-2 flex items-center justify-center gap-4 z-20">
          <button
            type="button"
            onClick={() => {
              setCreateMode('video');
              setSelectedMediaFiles([]);
              setUploadedPhotos([]);
              setUploadedMediaUrl(null);
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              createMode === 'video'
                ? 'bg-[#FE2C55] text-white shadow-[0_0_10px_rgba(254,44,85,0.4)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>فيديو</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateMode('photo');
              setUploadedMediaUrl(null);
              setUploadedPhotos([]);
              setSelectedMediaFiles([]);
              setIsReadyToPost(false);
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              createMode === 'photo'
                ? 'bg-[#00F2FE] text-[#07090E] font-black shadow-[0_0_10px_rgba(0,242,254,0.4)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>ألبوم صور</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopAllCameraTracks();
              setCreateMode('thought');
              setSelectedMediaFiles([]);
              setUploadedPhotos([]);
              setUploadedMediaUrl(null);
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              createMode === 'thought'
                ? 'bg-[#7928CA] text-white shadow-[0_0_10px_rgba(121,40,202,0.4)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>منشور نصي</span>
          </button>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotoUpload}
            className="hidden"
          />
        </div>
      )}

      {/* Bottom Control Bar or Post Drawer */}
      <div className="bg-[#07090E] p-4 border-t border-white/10 z-20">
        {!isReadyToPost ? (
          createMode === 'video' ? (
            <div className="flex items-center justify-around">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRecording}
                className="flex flex-col items-center gap-1 text-slate-300 hover:text-white min-h-[44px] cursor-pointer disabled:opacity-40"
              >
                <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                  <Upload className="w-5 h-5 text-[#00F2FE]" />
                </div>
                <span className="text-[11px]">تحميل</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </button>

              <button
                type="button"
                disabled={isPreparingRecorder || isInitializingCamera}
                onClick={() => {
                  if (isRecording) stopRecording();
                  else void startRecording();
                }}
                className="relative group p-1 min-h-[64px] min-w-[64px] flex items-center justify-center focus:outline-none cursor-pointer disabled:opacity-50"
                aria-label={isRecording ? 'إيقاف التسجيل' : 'بدء التسجيل'}
              >
                <div className="w-18 h-18 rounded-full border-4 border-white/40 flex items-center justify-center p-1">
                  <div
                    className={`transition-all duration-200 ${
                      isRecording
                        ? 'w-8 h-8 rounded-md bg-[#FE2C55]'
                        : 'w-14 h-14 rounded-full bg-[#FE2C55] shadow-neon-glow group-hover:scale-105'
                    }`}
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleFlipCamera()}
                disabled={isRecording || isInitializingCamera}
                className="flex flex-col items-center gap-1 text-slate-300 hover:text-white min-h-[44px] cursor-pointer disabled:opacity-40"
              >
                <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-[#FE2C55]" />
                </div>
                <span className="text-[11px]">قلب الكاميرا</span>
              </button>
            </div>
          ) : createMode === 'photo' ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              {cameraStream ? (
                <>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[#FE2C55] px-4 py-3 text-xs font-bold text-white"
                  >
                    <Camera className="h-4 w-4" />
                    التقاط الصورة
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFlipCamera()}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs font-bold text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    تبديل الكاميرا
                  </button>
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs font-bold text-white"
                  >
                    <Upload className="h-4 w-4" />
                    من المعرض
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void startCameraPreview(cameraFacingMode, videoQuality, true)}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[#FE2C55] px-4 py-3 text-xs font-bold text-white"
                  >
                    <Camera className="h-4 w-4" />
                    تشغيل الكاميرا
                  </button>
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs font-bold text-white"
                  >
                    <Upload className="h-4 w-4" />
                    اختيار الصور
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="text-center py-2">
              <span className="text-xs text-slate-400">
                اكتب رسالتك أو خاطرتك في المربع أعلاه ثم اضغط نشر
              </span>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h4 className="text-xs font-bold text-white">إعدادات النشر والخصوصية</h4>
              </div>

              <div className="flex items-center gap-1 bg-white/5 rounded-xl p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setPrivacy('public')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'public' ? 'bg-[#00F2FE] text-[#07090E]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  <span>عام</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPrivacy('followers')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'followers' ? 'bg-[#7928CA] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  <span>المتابعون</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPrivacy('private')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'private' ? 'bg-amber-500 text-black' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>خاص</span>
                </button>
              </div>
            </div>

            {createMode !== 'thought' && (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="اكتب وصفاً جذاباً للمحتوى... #TokFxe #ترند"
                className="w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#00F2FE]"
              />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsReadyToPost(false);
                  setUploadedMediaUrl(null);
                  setUploadedPhotos([]);
                  setSelectedMediaFiles([]);
                  if (createMode !== 'thought') {
                    void startCameraPreview(cameraFacingMode, videoQuality, true);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-slate-300 text-xs font-bold hover:bg-white/15 cursor-pointer"
              >
                إلغاء وإعادة
              </button>
              <button
                type="button"
                onClick={() => void handlePost()}
                disabled={isUploading}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#00F2FE] via-[#7928CA] to-[#FE2C55] text-white text-xs font-bold shadow-neon-glow active:scale-98 cursor-pointer"
              >
                {isUploading ? 'جارٍ رفع الوسائط...' : 'نشر الآن 🚀'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
