import React, { useState, useRef, useEffect } from 'react';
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
  Play,
  Search,
  Loader2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadMediaToStorage } from '../../services/storageService';
import { searchOpenMusic, type OpenMusicTrack } from '../../services/musicService';
import exploreBanner from '../../assets/images/fextok_explore_banner_1793478781984.jpg';

export const CreateModal: React.FC = () => {
  const { setCurrentTab, addNewVideo, showToast, currentUser, videos } = useApp();

  const [createMode, setCreateMode] = useState<'video' | 'photo' | 'thought'>('video');
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [timerDuration, setTimerDuration] = useState<number>(15);
  const [activeSpeed, setActiveSpeed] = useState<string>('1x');
  const [activeFilter, setActiveFilter] = useState<string>('neon');
  const [flashOn, setFlashOn] = useState(false);
  const [caption, setCaption] = useState('');
  const [thoughtText, setThoughtText] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'followers' | 'private'>('public');
  const [isReadyToPost, setIsReadyToPost] = useState(false);
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState<string | null>(null);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [selectedMediaFiles, setSelectedMediaFiles] = useState<File[]>([]);
  const [selectedMusicFile, setSelectedMusicFile] = useState<File | null>(null);
  const [selectedMusicTitle, setSelectedMusicTitle] = useState('');
  const [selectedMusicUrl, setSelectedMusicUrl] = useState('');
  const [isMusicLibraryOpen, setIsMusicLibraryOpen] = useState(false);
  const [musicSearchQuery, setMusicSearchQuery] = useState('');
  const [musicSearchResults, setMusicSearchResults] = useState<OpenMusicTrack[]>([]);
  const [isMusicSearching, setIsMusicSearching] = useState(false);
  const [musicSearchError, setMusicSearchError] = useState('');
  const [selectedOpenMusic, setSelectedOpenMusic] = useState<OpenMusicTrack | null>(null);
  const [musicVolume, setMusicVolume] = useState(0.8);
  const [originalAudioVolume, setOriginalAudioVolume] = useState(0.35);
  const [isUploading, setIsUploading] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacingMode, setCameraFacingMode] =
    useState<'user' | 'environment'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const cameraPreviewRef = useRef<HTMLVideoElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const recordIntervalRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const previewUrlRef = useRef<string | null>(null);
  const cameraRequestRef = useRef(0);
  const isMountedRef = useRef(true);

  const stopPhotoCamera = () => {
    cameraRequestRef.current += 1;
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    setFlashOn(false);
  };

  // Android browsers expose the LED torch through MediaStreamTrack constraints.
  // Not every camera supports it; report that accurately instead of simulating a flash.
  const setCameraTorch = async (stream: MediaStream, enabled: boolean): Promise<boolean> => {
    const track = stream.getVideoTracks()[0];
    if (!track) return false;
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
    if (!capabilities.torch) return false;
    await track.applyConstraints({
      advanced: [{ torch: enabled } as unknown as MediaTrackConstraintSet],
    });
    return true;
  };

  const toggleCameraTorch = async () => {
    const next = !flashOn;
    if (!cameraStream) {
      setFlashOn(next);
      showToast(next
        ? 'سيتم تشغيل الفلاش إذا كانت الكاميرا الخلفية تدعمه عند بدء التصوير.'
        : 'تم إيقاف الفلاش.');
      return;
    }
    try {
      const applied = await setCameraTorch(cameraStream, next);
      if (!applied) {
        setFlashOn(false);
        showToast('الفلاش غير مدعوم في الكاميرا الحالية. جرّب الكاميرا الخلفية.');
        return;
      }
      setFlashOn(next);
      showToast(next ? 'تم تشغيل فلاش الكاميرا.' : 'تم إيقاف فلاش الكاميرا.');
    } catch (error) {
      setFlashOn(false);
      console.warn('[Tok Fxe Camera] Torch toggle failed:', error);
      showToast('تعذر تشغيل الفلاش. قد لا تدعمه هذه الكاميرا.');
    }
  };

  const toggleCameraFacing = () => {
    if (isRecording) {
      showToast('أوقف التسجيل أولاً، ثم بدّل الكاميرا وأعد التسجيل.');
      return;
    }
    const next = cameraFacingMode === 'environment' ? 'user' : 'environment';
    setCameraFacingMode(next);
    if (createMode === 'photo' || cameraStream) {
      void startPhotoCamera(next);
    } else {
      showToast(next === 'user'
        ? 'تم اختيار الكاميرا الأمامية للتصوير التالي.'
        : 'تم اختيار الكاميرا الخلفية للتصوير التالي.');
    }
  };

  const startPhotoCamera = async (
    facingMode: 'user' | 'environment' = cameraFacingMode
  ): Promise<void> => {
    const requestId = ++cameraRequestRef.current;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      const message = 'الكاميرا تتطلب اتصالاً آمناً HTTPS ومتصفحاً يدعم الوصول إلى الكاميرا.';
      setCameraError(message);
      showToast(message);
      return;
    }

    // Read the active device before releasing it. Android browsers may return
    // the same physical lens when facingMode is only "ideal".
    const previousTrack = cameraStream?.getVideoTracks()[0];
    const previousAudioTracks = cameraStream?.getAudioTracks().filter((track) => track.readyState === 'live') || [];
    const previousDeviceId = previousTrack?.getSettings().deviceId;
    let stream: MediaStream | null = null;

    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const videoInputs = devices.filter((device) => device.kind === 'videoinput');
      const facingLabel = facingMode === 'user'
        ? /front|user|fac(e|ing)/i
        : /back|rear|environment|world/i;
      const labelledDevice = videoInputs.find((device) => facingLabel.test(device.label));
      const alternateDevice = videoInputs.length > 1
        ? videoInputs.find((device) => device.deviceId !== previousDeviceId)
        : undefined;
      const preferredDevice = labelledDevice || alternateDevice;

      previousTrack?.stop();
      setCameraStream(null);
      // Give Android Camera2/WebView time to release the previous lens.
      await new Promise((resolve) => window.setTimeout(resolve, 400));

      const baseVideo: MediaTrackConstraints = {
        width: { ideal: 1280 },
        height: { ideal: 720 },
      };
      if (preferredDevice?.deviceId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { ...baseVideo, deviceId: { exact: preferredDevice.deviceId } },
            audio: createMode === 'video',
          });
        } catch (deviceError) {
          console.warn('[Tok Fxe Camera] Exact camera device unavailable; enforcing facingMode:', deviceError);
        }
      }
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { ...baseVideo, facingMode: { exact: facingMode } },
          audio: createMode === 'video',
        });
      }
      const nextTrack = stream.getVideoTracks()[0];
      if (!nextTrack) throw new Error('NO_VIDEO_TRACK');
      const actualDeviceId = nextTrack.getSettings().deviceId;
      if (videoInputs.length > 1 && previousDeviceId && actualDeviceId === previousDeviceId) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('CAMERA_DID_NOT_SWITCH');
      }

      if (!stream.getVideoTracks().length) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('NO_VIDEO_TRACK');
      }
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      setCameraFacingMode(facingMode);
      setCameraError(null);
      setCameraStream(new MediaStream([...previousAudioTracks, nextTrack]));
      if (flashOn && facingMode === 'environment') {
        try {
          const applied = await setCameraTorch(stream, true);
          if (!applied) setFlashOn(false);
        } catch (torchError) {
          console.warn('[Tok Fxe Camera] Torch unavailable after camera switch:', torchError);
          setFlashOn(false);
        }
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      const message =
        name === 'NotAllowedError'
          ? 'تم رفض إذن الكاميرا. اسمح للمتصفح باستخدام الكاميرا من إعدادات الموقع.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'لم يتم العثور على كاميرا مناسبة في هذا الجهاز.'
            : name === 'NotReadableError'
              ? 'الكاميرا مشغولة بتطبيق آخر. أغلق التطبيقات التي تستخدمها ثم أعد المحاولة.'
              : name === 'SecurityError'
                ? 'المتصفح منع الكاميرا. تحقق من HTTPS وأذونات الموقع.'
                : 'تعذر تشغيل الكاميرا. تحقق من الأذونات وأن الكاميرا غير مستخدمة.';
      stream?.getTracks().forEach((track) => track.stop());
      console.error('[Tok Fxe Camera] Capture camera failed:', error);
      setCameraError(message);
      showToast(message);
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

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) {
        showToast('تعذر حفظ الصورة الملتقطة.');
        return;
      }

      const photoFile = new File([blob], `tokfxe-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
      const photoUrl = URL.createObjectURL(photoFile);
      setSelectedMediaFiles([photoFile]);
      setUploadedPhotos([photoUrl]);
      setUploadedMediaUrl(photoUrl);
      setIsReadyToPost(true);
      stopPhotoCamera();
      showToast('تم التقاط الصورة بنجاح. راجعها قبل النشر.');
    }, 'image/jpeg', 0.92);
  };

  // Filter styles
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
  };

  const startRecording = async (): Promise<void> => {
    if (isRecording || mediaRecorderRef.current?.state === 'recording') return;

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

    let stream: MediaStream | null = cameraStream;

    try {
      // Reuse the active camera preview. Photo mode may have acquired video
      // without audio, so acquire only the missing microphone track on demand.
      if (!stream || !stream.getVideoTracks().some((track) => track.readyState === 'live')) {
        throw new Error('CAMERA_STREAM_NOT_READY');
      }
      if (!stream.getAudioTracks().some((track) => track.readyState === 'live')) {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        // The permission prompt may resolve after the create screen unmounts.
        // Release the newly granted microphone instead of starting a recorder.
        if (!isMountedRef.current) {
          audioOnly.getTracks().forEach((track) => track.stop());
          return;
        }
        const microphoneTracks = audioOnly.getAudioTracks();
        if (!microphoneTracks.length) {
          audioOnly.getTracks().forEach((track) => track.stop());
          throw new Error('MICROPHONE_TRACK_NOT_AVAILABLE');
        }
        stream = new MediaStream([...stream.getVideoTracks(), ...microphoneTracks]);
        setCameraStream(stream);
      }

      const supportedMimeType = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ].find((mimeType) => MediaRecorder.isTypeSupported(mimeType));

      const recorder = new MediaRecorder(
        stream,
        supportedMimeType
          ? { mimeType: supportedMimeType, videoBitsPerSecond: 2_000_000 }
          : undefined,
      );

      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      setCameraStream(stream);
      setCameraError(null);
      if (flashOn && cameraFacingMode === 'environment') {
        try {
          const applied = await setCameraTorch(stream, true);
          if (!applied) {
            setFlashOn(false);
            showToast('الفلاش غير مدعوم في هذه الكاميرا.');
          } else {
            setFlashOn(true);
          }
        } catch (torchError) {
          console.warn('[Tok Fxe Camera] Torch could not be enabled for recording:', torchError);
          setFlashOn(false);
        }
      }

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) recordedChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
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

        stream?.getTracks().forEach((track) => track.stop());
        setCameraStream(null);
        setFlashOn(false);
        mediaRecorderRef.current = null;
        setIsRecording(false);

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

        setSelectedMediaFiles([file]);
        setUploadedPhotos([]);
        setUploadedMediaUrl(previewUrl);
        setRecordProgress(100);
        setIsReadyToPost(true);
        showToast('تم تسجيل الفيديو وحفظ معاينته. أضف الوصف ثم انشره.');
      };

      recorder.start(1000);
      setIsRecording(true);
      setRecordProgress(0);

      const startedAt = Date.now();
      const durationMs = timerDuration * 1000;
      recordIntervalRef.current = window.setInterval(() => {
        const progress = Math.min(100, ((Date.now() - startedAt) / durationMs) * 100);
        setRecordProgress(progress);
        if (progress >= 100) stopRecording();
      }, 100);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      mediaRecorderRef.current = null;
      setCameraStream(null);
      setIsRecording(false);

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
      const url = URL.createObjectURL(file);
      setSelectedMediaFiles([file]);
      setUploadedMediaUrl(url);
      setIsReadyToPost(true);
      showToast(`تم رفع ملف: ${file.name}`);
    }
  };

  const handleOpenMusicSearch = async () => {
    if (musicSearchQuery.trim().length < 2) { setMusicSearchError('اكتب كلمتين على الأقل للبحث.'); return; }
    setIsMusicSearching(true);
    setMusicSearchError('');
    try {
      setMusicSearchResults(await searchOpenMusic(musicSearchQuery.trim()));
    } catch (error) {
      setMusicSearchError(error instanceof Error ? error.message : 'تعذر البحث عن الموسيقى.');
    } finally {
      setIsMusicSearching(false);
    }
  };

  const chooseOpenMusic = (track: OpenMusicTrack) => {
    setSelectedMusicFile(null);
    setSelectedOpenMusic(track);
    setSelectedMusicUrl(track.audioUrl);
    setSelectedMusicTitle(track.title);
    setIsMusicLibraryOpen(false);
    showToast('تم اختيار الموسيقى المفتوحة. تأكد من ظهور بيانات الفنان والترخيص مع المنشور.');
  };

  const handleMusicUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      showToast('اختر ملفاً صوتياً مثل MP3 أو M4A أو WAV.');
      event.target.value = '';
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('حجم الموسيقى يجب ألا يتجاوز 20 ميغابايت.');
      event.target.value = '';
      return;
    }
    setSelectedMusicFile(file);
    setSelectedOpenMusic(null);
    setSelectedMusicUrl('');
    setSelectedMusicTitle(file.name.replace(/\\.[^.]+$/, ''));
    showToast('تم اختيار الموسيقى. ستُرفق بالمحتوى عند النشر.');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    stopPhotoCamera();
    const files = e.target.files;
    if (files && files.length > 0) {
      const selectedFiles = Array.from(files);
      const urls = selectedFiles.map((file) => URL.createObjectURL(file));
      setSelectedMediaFiles(selectedFiles);
      setUploadedPhotos(urls);
      setUploadedMediaUrl(urls[0]);
      setIsReadyToPost(true);
      showToast(`تم اختيار ${urls.length} صور للألبوم 📸`);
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
        musicTitle: 'خواطر نيون هادئة - Tok Fxe',
        hashtags: ['#TokFxe', '#خواطر', '#منشور'],
        privacy,
      });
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
        const musicUrl = currentUser && selectedMusicFile
          ? (await uploadMediaToStorage(selectedMusicFile, 'audio', currentUser.uid)).downloadUrl
          : selectedMusicUrl;

        addNewVideo({
        caption: caption || 'ألبوم صور جديد على Tok Fxe 📸✨ #TokFxe',
        mediaType: 'image',
        posterUrl: photoUrls[0],
        photos: photoUrls,
        musicTitle: selectedMusicTitle || 'أجواء تصوير احترافي - Tok Fxe',
        musicUrl,
        musicVolume,
        originalAudioVolume,
        musicLicense: selectedOpenMusic?.license,
        musicLicenseUrl: selectedOpenMusic?.licenseUrl,
        musicSourceUrl: selectedOpenMusic?.sourceUrl,
        musicAttribution: selectedOpenMusic?.attribution,
        musicAuthor: selectedMusicFile ? currentUser?.displayName || 'موسيقى المستخدم' : 'Tok Fxe',
        hashtags: ['#TokFxe', '#تصوير', '#ألبوم_صور'],
        privacy,
        });
      } catch (error) {
        console.error('[Tok Fxe] Photo upload failed:', error);
        showToast('فشل رفع الصور. تحقق من الاتصال وإعدادات التخزين ثم أعد المحاولة.');
      } finally {
        setIsUploading(false);
      }
      return;
    }

    // Video Post
    setIsUploading(true);
    try {
      const videoUrl = currentUser && selectedMediaFiles[0]
        ? (await uploadMediaToStorage(selectedMediaFiles[0], 'videos', currentUser.uid)).downloadUrl
        : uploadedMediaUrl || '/videos/fextok_cyber_city.mp4';
      const musicUrl = currentUser && selectedMusicFile
        ? (await uploadMediaToStorage(selectedMusicFile, 'audio', currentUser.uid)).downloadUrl
        : selectedMusicUrl;
      addNewVideo({
      caption: caption || 'تحدي جديد مع Tok Fxe 🚀✨ #TokFxe',
      videoUrl,
      posterUrl: '/posters/fextok_cyber_city.jpg',
      musicTitle: selectedMusicTitle || 'الصوت الأصلي - أحدث صوت ترند',
      musicAuthor: selectedMusicFile ? currentUser?.displayName || 'موسيقى المستخدم' : 'Tok Fxe',
      musicUrl,
      musicVolume,
      originalAudioVolume,
      musicLicense: selectedOpenMusic?.license,
      musicLicenseUrl: selectedOpenMusic?.licenseUrl,
      musicSourceUrl: selectedOpenMusic?.sourceUrl,
      musicAttribution: selectedOpenMusic?.attribution,
      mediaType: 'video',
      hashtags: ['#TokFxe', '#ترند', '#إبداع'],
      privacy,
      });
    } catch (error) {
      console.error('[Tok Fxe] Video upload failed:', error);
      showToast('فشل رفع الفيديو. تحقق من الاتصال وإعدادات التخزين ثم أعد المحاولة.');
    } finally {
      setIsUploading(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (recordIntervalRef.current !== null) {
        window.clearInterval(recordIntervalRef.current);
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        try {
          recorder.stop();
        } catch {
          // The stream is stopped below even if the recorder already ended.
        }
        recorder.stream.getTracks().forEach((track) => track.stop());
      }
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const video = cameraPreviewRef.current;
    if (!video || !cameraStream) return;

    video.srcObject = cameraStream;
    void video.play().catch((error) => {
      console.warn('[Tok Fxe Camera] Preview playback failed:', error);
      setCameraError('تعذر عرض معاينة الكاميرا. أعد تشغيل الكاميرا.');
    });

    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [cameraStream]);

  // Start the live camera preview immediately when the create screen opens,
  // just like TikTok. Recording still requests microphone permission only
  // after the user presses the capture button.
  useEffect(() => {
    if ((createMode === 'video' || createMode === 'photo') && !isReadyToPost && !cameraStream) {
      void startPhotoCamera(cameraFacingMode);
    }
  }, [createMode, isReadyToPost, cameraStream]);

  useEffect(() => {
    return () => {
      cameraRequestRef.current += 1;
      cameraStream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraStream]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between w-full h-full overflow-hidden select-none">
      {/* Viewfinder Canvas / Camera Simulation or Mode UI */}
      <div className={`relative w-full h-full overflow-hidden flex items-center justify-center ${filterStyles[activeFilter]}`}>
        {createMode === 'thought' ? (
          /* Text Post Canvas */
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
        ) : createMode === 'photo' && cameraStream ? (
          <div className="relative w-full h-full bg-black">
            <video
              ref={cameraPreviewRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
        ) : createMode === 'video' && cameraStream ? (
          <div className="relative w-full h-full bg-black">
            <video
              ref={cameraPreviewRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
        ) : uploadedMediaUrl ? (
          createMode === 'video' ? (
            <video
              ref={videoPreviewRef}
              src={uploadedMediaUrl}
              autoPlay
              loop
              playsInline
              muted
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
        ) : (
          <div className="relative w-full h-full bg-radial from-[#121829] via-[#07090E] to-black flex items-center justify-center">
            {/* Viewfinder Grid Guidelines */}
            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-20">
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div />
            </div>

            {/* Glowing neon camera reticle */}
            <div className={`relative w-48 h-48 rounded-full border-2 border-dashed ${isRecording ? 'border-[#FE2C55] animate-pulse' : 'border-[#00F2FE]/40'} flex items-center justify-center`}>
              <Film className="w-12 h-12 text-slate-500/50" />
            </div>
            {(createMode === 'video' || createMode === 'photo') && !cameraStream && (
              <div className="absolute bottom-1/3 left-4 right-4 flex flex-col items-center gap-3 text-center">
                <p className="text-xs text-slate-300">{cameraError || 'جارٍ تشغيل الكاميرا مباشرة… اسمح بالوصول إليها إذا طلب المتصفح ذلك.'}</p>
                {cameraError && (
                  <button type="button" onClick={() => void startPhotoCamera(cameraFacingMode)} className="rounded-full bg-[#FE2C55] px-5 py-2 text-xs font-bold text-white">إعادة تشغيل الكاميرا</button>
                )}
              </div>
            )}
            {createMode === 'photo' && (
              <p className="mt-5 max-w-xs px-5 text-center text-xs text-slate-300">
                {cameraError || 'شغّل الكاميرا لالتقاط صورة، أو اختر صورة من جهازك.'}
              </p>
            )}
          </div>
        )}

        {/* Top Header Overlay */}
        <div className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between z-20 bg-gradient-to-b from-black/80 to-transparent">
          <button
            onClick={() => setCurrentTab('feed')}
            className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Sound Picker Pill */}
          <button
            onClick={() => showToast('اختيار نغمات وأصوات Tok Fxe')}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-xs text-white font-bold hover:border-[#00F2FE] transition-colors cursor-pointer"
          >
            <Music2 className="w-3.5 h-3.5 text-[#00F2FE]" />
            <span>إضافة صوت وموسيقى</span>
          </button>

          <div className="w-9" />
        </div>

        {/* Right Camera Tools Rail (in video mode) */}
        {createMode === 'video' && (
          <div className="absolute top-16 left-4 z-20 flex flex-col gap-4 bg-black/30 backdrop-blur-md p-2 rounded-2xl border border-white/10">
            <button
              onClick={() => void toggleCameraTorch()}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${flashOn ? 'text-[#00F2FE]' : 'text-white'} cursor-pointer`}
              title="فلاش"
            >
              <Zap className="w-4 h-4" />
            </button>

            <button
              onClick={toggleCameraFacing}
              disabled={isRecording}
              aria-label="تبديل الكاميرا الأمامية والخلفية"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:text-[#00F2FE] cursor-pointer"
              title="تبديل الكاميرا"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                const nextTimer = timerDuration === 15 ? 60 : timerDuration === 60 ? 180 : 15;
                setTimerDuration(nextTimer);
                showToast(`مدة الفيديو: ${nextTimer} ثانية`);
              }}
              className="w-9 h-9 rounded-full flex flex-col items-center justify-center text-white cursor-pointer"
              title="مدة الفيديو"
            >
              <Clock className="w-4 h-4" />
              <span className="text-[9px] font-mono mt-0.5">{timerDuration}s</span>
            </button>

            <button
              onClick={() => {
                const filters = ['none', 'neon', 'sunset', 'cyber', 'mono'];
                const nextIdx = (filters.indexOf(activeFilter) + 1) % filters.length;
                setActiveFilter(filters[nextIdx]);
                showToast(`فلتر: ${filters[nextIdx]}`);
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:text-[#FE2C55] cursor-pointer"
              title="الفلاتر والمؤثرات"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Speed Selector (in video mode) */}
        {createMode === 'video' && (
          <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 flex items-center bg-black/40 backdrop-blur-md rounded-full p-1 border border-white/10">
            {['0.5x', '1x', '2x'].map((spd) => (
              <button
                key={spd}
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

        {/* Progress Bar during recording */}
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
            onClick={() => {
              stopPhotoCamera();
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
            onClick={() => {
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

      {createMode !== 'thought' && (
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#090d17] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white"><Music2 className="h-4 w-4 text-[#00F2FE]" /> إضافة موسيقى</div>
            <p className="truncate text-[11px] text-slate-400">{selectedMusicTitle || 'اختر صوتاً من هاتفك لإضافته إلى الفيديو أو الصور'}</p>
          </div>
          <input ref={musicInputRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg" onChange={handleMusicUpload} className="hidden" />
          <button type="button" onClick={() => setIsMusicLibraryOpen(true)} className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-cyan-500/15 px-3 text-xs font-bold text-cyan-100 hover:bg-cyan-500/25">
            <Music2 className="h-4 w-4" /> المكتبة
          </button>
          <button type="button" onClick={() => musicInputRef.current?.click()} className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20">
            <Upload className="h-4 w-4" /> الهاتف
          </button>
          {(selectedMusicFile || selectedMusicUrl) && <button type="button" onClick={() => { setSelectedMusicFile(null); setSelectedOpenMusic(null); setSelectedMusicUrl(''); setSelectedMusicTitle(''); if (musicInputRef.current) musicInputRef.current.value = ''; }} className="rounded-lg p-2 text-slate-400" aria-label="إزالة الموسيقى"><X className="h-4 w-4" /></button>}
          {(selectedMusicFile || selectedMusicUrl) && <div className="grid w-full grid-cols-2 gap-3 pt-2 text-[10px] text-slate-300">
            <label className="flex flex-col gap-1">مستوى الموسيقى <input type="range" min="0" max="1" step="0.05" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} className="w-full accent-cyan-400" /></label>
            <label className="flex flex-col gap-1">صوت الفيديو الأصلي <input type="range" min="0" max="1" step="0.05" value={originalAudioVolume} onChange={(event) => setOriginalAudioVolume(Number(event.target.value))} className="w-full accent-rose-400" /></label>
          </div>}
        </div>
      )}

      {isMusicLibraryOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="مكتبة الموسيقى">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#101522] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 p-4"><div><h3 className="font-bold">مكتبة أصوات Tok Fxe</h3><p className="mt-1 text-[10px] text-slate-400">الأصوات المرفقة بمقاطع منشورة داخل التطبيق</p></div><button onClick={() => setIsMusicLibraryOpen(false)} className="rounded-full bg-white/10 p-2"><X className="h-4 w-4" /></button></div>
            <div className="space-y-3 p-3">
              <div className="flex gap-2"><input value={musicSearchQuery} onChange={(event) => setMusicSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void handleOpenMusicSearch(); }} placeholder="ابحث عن موسيقى أو فنان..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none" /><button onClick={() => void handleOpenMusicSearch()} disabled={isMusicSearching} className="rounded-xl bg-cyan-500 px-3 text-white disabled:opacity-50">{isMusicSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}</button></div>
              <p className="text-[10px] leading-5 text-slate-400">نتائج مفتوحة من Openverse بترخيص CC0 أو Public Domain أو CC BY. تحقق من صفحة المصدر وحقوق المقطع قبل النشر التجاري؛ معلومات الترخيص قد تحتاج إلى مراجعة.</p>
              {musicSearchError && <p className="text-xs text-rose-300">{musicSearchError}</p>}
              <div className="max-h-[34vh] space-y-2 overflow-y-auto">
                {musicSearchResults.map((track) => (
                  <div key={track.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{track.title}</p><p className="truncate text-[10px] text-slate-400">{track.artist} · {track.license}</p></div><button onClick={() => chooseOpenMusic(track)} className="rounded-lg bg-cyan-500/20 px-3 py-2 text-[10px] font-bold text-cyan-100">اختيار</button></div>
                    <audio controls preload="none" src={track.audioUrl} className="mt-2 h-8 w-full" />
                    <a href={track.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 block truncate text-[10px] text-cyan-300 underline">المصدر والترخيص: {track.licenseUrl}</a>
                  </div>
                ))}
                {musicSearchResults.length === 0 && !isMusicSearching && <p className="py-3 text-center text-[11px] text-slate-400">ابحث عن موسيقى للعثور على مقاطع مفتوحة.</p>}
              </div>
              <div className="border-t border-white/10 pt-3"><p className="mb-2 text-[10px] font-bold text-slate-300">أصوات Tok Fxe المنشورة</p>
              {videos.filter((item) => Boolean(item.musicUrl)).map((item) => (
                <button key={item.id} onClick={() => { setSelectedMusicFile(null); setSelectedOpenMusic(null); setSelectedMusicUrl(item.musicUrl || ''); setSelectedMusicTitle(item.musicTitle); setIsMusicLibraryOpen(false); showToast('تم اختيار الصوت من مكتبة Tok Fxe.'); }} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3 text-right hover:bg-white/10">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-400/15"><Music2 className="h-5 w-5 text-cyan-300" /></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{item.musicTitle}</span><span className="mt-1 block truncate text-[10px] text-slate-400">{item.musicAuthor || item.creator.name}</span></span><Play className="h-4 w-4 text-cyan-300" />
                </button>
              ))}
              {videos.every((item) => !item.musicUrl) && <div className="py-2 text-center text-[10px] text-slate-500">لا توجد أصوات منشورة بعد.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Control Bar or Post Drawer */}
      <div className="bg-[#07090E] p-4 border-t border-white/10 z-20">
        {!isReadyToPost ? (
          createMode === 'video' ? (
            <div className="flex items-center justify-around">
              {/* Upload from device */}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-1 text-slate-300 hover:text-white min-h-[44px] cursor-pointer"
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

              {/* Big Record Button */}
              <button
                onClick={() => {
                  if (isRecording) stopRecording();
                  else void startRecording();
                }}
                className="relative group p-1 min-h-[64px] min-w-[64px] flex items-center justify-center focus:outline-none cursor-pointer"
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

              {/* Effects Shortcut */}
              <button
                onClick={() => showToast('المؤثرات الذكية قيد التشغيل ✨')}
                className="flex flex-col items-center gap-1 text-slate-300 hover:text-white min-h-[44px] cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-[#FE2C55]" />
                </div>
                <span className="text-[11px]">مؤثرات</span>
              </button>
            </div>
          ) : createMode === 'photo' ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              {cameraStream ? (
                <>
                  <button
                    onClick={() => void toggleCameraTorch()}
                    className={`flex min-h-11 items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ${flashOn ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}
                    aria-label="تشغيل أو إيقاف فلاش الكاميرا"
                  >
                    <Zap className="h-4 w-4" />
                    الفلاش
                  </button>
                  <button
                    onClick={capturePhoto}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[#FE2C55] px-4 py-3 text-xs font-bold text-white"
                  >
                    <Camera className="h-4 w-4" />
                    التقاط الصورة
                  </button>
                  <button
                    onClick={toggleCameraFacing}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs font-bold text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    تبديل الكاميرا
                  </button>
                  <button
                    onClick={stopPhotoCamera}
                    className="min-h-11 rounded-xl bg-white/10 px-4 py-3 text-xs font-bold text-white"
                  >
                    إيقاف الكاميرا
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => void startPhotoCamera()}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[#FE2C55] px-4 py-3 text-xs font-bold text-white"
                  >
                    <Camera className="h-4 w-4" />
                    تشغيل الكاميرا
                  </button>
                  <button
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
          /* Post Confirmation Form with Privacy Controls */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h4 className="text-xs font-bold text-white">إعدادات النشر والخصوصية</h4>
              </div>

              {/* Privacy Selector */}
              <div className="flex items-center gap-1 bg-white/5 rounded-xl p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setPrivacy('public')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'public'
                      ? 'bg-[#00F2FE] text-[#07090E]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="عام"
                >
                  <Globe className="w-3 h-3" />
                  <span>عام</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPrivacy('followers')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'followers'
                      ? 'bg-[#7928CA] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="المتابعون فقط"
                >
                  <Users className="w-3 h-3" />
                  <span>المتابعون</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPrivacy('private')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    privacy === 'private'
                      ? 'bg-amber-500 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="خاص بي فقط"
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
                onClick={() => {
                  setIsReadyToPost(false);
                  setUploadedMediaUrl(null);
                  setUploadedPhotos([]);
                }}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-slate-300 text-xs font-bold hover:bg-white/15 cursor-pointer"
              >
                إلغاء وإعادة
              </button>
              <button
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
