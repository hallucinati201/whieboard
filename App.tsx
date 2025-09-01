import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Toolbar } from './components/Toolbar';
import { Canvas } from './components/Canvas';
import { Timeline } from './components/Timeline';
import { PreviewModal } from './components/PreviewModal';
import { CanvasElement, ElementType, CameraKeyframe, HandSettings, HandAnimationStyle } from './types';
import { useResizable } from './hooks/useResizable';
import { HAND_IMAGES } from './components/icons';

const easeInOutCubic = (t: number): number => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const AudioController: React.FC<{
  elements: CanvasElement[];
  playbackTime: number;
  isPlaying: boolean;
}> = ({ elements, playbackTime, isPlaying }) => {
  const audioElementsRef = useRef<{ [id: string]: { audio: HTMLAudioElement, lastPlayedTime: number } }>({});
  const lastPlaybackTimeRef = useRef(0);

  useEffect(() => {
    const audioOnlyElements = elements.filter(el => el.type === ElementType.AUDIO);
    const currentAudioIds = audioOnlyElements.map(el => el.id);

    // Create new audio elements
    audioOnlyElements.forEach(el => {
      if (!audioElementsRef.current[el.id]) {
        const audio = new Audio(el.content);
        audioElementsRef.current[el.id] = { audio, lastPlayedTime: -1 };
      }
      // Update properties that might change
      const audioContainer = audioElementsRef.current[el.id];
      if (audioContainer) {
          audioContainer.audio.muted = !el.visible;
      }
    });

    // Remove old audio elements
    Object.keys(audioElementsRef.current).forEach(id => {
      if (!currentAudioIds.includes(id)) {
        audioElementsRef.current[id].audio.pause();
        delete audioElementsRef.current[id];
      }
    });
  }, [elements]);
  
  useEffect(() => {
    const isSeeking = Math.abs(playbackTime - lastPlaybackTimeRef.current) > 0.1 && !isPlaying;
    
    if (!isPlaying) {
      Object.values(audioElementsRef.current).forEach(container => container.audio.pause());
       if (isSeeking) { // If seeking while paused, set time for all tracks
         elements.forEach(el => {
            if (el.type === ElementType.AUDIO) {
                const container = audioElementsRef.current[el.id];
                if (container) {
                    container.audio.currentTime = Math.max(0, playbackTime - el.delay);
                }
            }
         });
       }
      lastPlaybackTimeRef.current = playbackTime;
      return;
    }

    elements.forEach(el => {
      if (el.type === ElementType.AUDIO) {
        const container = audioElementsRef.current[el.id];
        if (!container) return;
        const { audio } = container;
        const startTime = el.delay;
        const endTime = el.delay + el.duration;
        const isInRange = playbackTime >= startTime && playbackTime < endTime;

        if (isInRange) {
          // If playback enters the range, or if we seeked into the range
          if (audio.paused || (isSeeking && lastPlaybackTimeRef.current < startTime)) {
            audio.currentTime = playbackTime - startTime;
            if (el.visible) {
              audio.play().catch(e => console.error("Audio play failed", e));
            }
          }
        } else {
          if (!audio.paused) {
            audio.pause();
          }
        }
      }
    });

    lastPlaybackTimeRef.current = playbackTime;
  }, [playbackTime, isPlaying, elements]);

  return null;
};


const App: React.FC = () => {
  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [cameraKeyframes, setCameraKeyframes] = useState<CameraKeyframe[]>([
      { id: uuidv4(), time: 0, x: 0, y: 0, zoom: 1 }
  ]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [canvasColor, setCanvasColor] = useState('#FFFFFF');
  const [handSettings, setHandSettings] = useState<HandSettings>({ size: 150, wobbleIntensity: 1, src: HAND_IMAGES[0], animationStyle: HandAnimationStyle.REALISTIC });

  // Modal States
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  
  const animationFrameRef = useRef<number | null>(null);
  const playbackStartTimeRef = useRef<number>(0);
  const canvasToCaptureRef = useRef<HTMLDivElement>(null);

  const { height: timelineHeight, isResizing, resizerProps } = useResizable({ initialHeight: 250, minHeight: 100, maxHeight: 500 });

  const totalDuration = useMemo(() => {
    const elementDuration = elements.reduce((max, el) => Math.max(max, el.delay + el.duration), 5);
    const cameraDuration = cameraKeyframes.reduce((max, kf) => Math.max(max, kf.time), 0);
    return Math.max(elementDuration, cameraDuration);
  }, [elements, cameraKeyframes]);
  
  const cameraTransform = useMemo(() => {
    const sortedKeyframes = [...cameraKeyframes].sort((a, b) => a.time - b.time);
    let startKf = sortedKeyframes.find(kf => kf.time <= playbackTime) ?? sortedKeyframes[0];
    let endKf = sortedKeyframes.find(kf => kf.time > playbackTime) ?? startKf;

    if (!startKf) return 'scale(1) translate(0px, 0px)';

    const timeDiff = endKf.time - startKf.time;
    const progress = timeDiff > 0 ? (playbackTime - startKf.time) / timeDiff : 1;
    const easedProgress = easeInOutCubic(progress);

    const currentZoom = startKf.zoom + (endKf.zoom - startKf.zoom) * easedProgress;
    const currentX = startKf.x + (endKf.x - startKf.x) * easedProgress;
    const currentY = startKf.y + (endKf.y - startKf.y) * easedProgress;

    // Center the view before applying camera pan/zoom
    const canvasWidth = canvasToCaptureRef.current?.clientWidth ?? window.innerWidth;
    const canvasHeight = canvasToCaptureRef.current?.clientHeight ?? window.innerHeight;
    
    const centeredX = -currentX * currentZoom + canvasWidth / 2 * (1 - currentZoom);
    const centeredY = -currentY * currentZoom + canvasHeight / 2 * (1 - currentZoom);

    return `scale(${currentZoom}) translate(${centeredX}px, ${centeredY}px)`;
  }, [playbackTime, cameraKeyframes, isResizing]); // isResizing helps recalc on canvas resize


  const handleAddElement = (type: ElementType, content?: string, dimensions?: { width?: number; height?: number, name?: string, duration?: number }) => {
    let width, height;

    if (type === ElementType.AUDIO) {
        width = 0;
        height = 0;
    } else {
        width = dimensions?.width || (type === ElementType.TEXT ? 250 : 150);
        height = dimensions?.height || (type === ElementType.TEXT ? 50 : 150);
    }
    
    const newElement: CanvasElement = {
      id: uuidv4(),
      type,
      content: content || 'Hello World',
      name: dimensions?.name,
      x: 150,
      y: 150,
      width,
      height,
      delay: Math.floor(playbackTime),
      duration: dimensions?.duration || 3,
      rotation: 0,
      color: canvasColor === '#FFFFFF' ? '#000000' : '#FFFFFF',
      fontSize: type === ElementType.TEXT ? 40 : undefined,
      fontFamily: type === ElementType.TEXT ? "'Patrick Hand', cursive" : undefined,
      visible: true,
    };
    setElements(prev => [...prev, newElement]);
    setSelectedElementId(newElement.id);
  };
  
  const handleUpdateElement = useCallback((id: string, updates: Partial<CanvasElement>) => {
    setElements(prev => prev.map(el => el.id === id ? { ...el, ...updates } : el));
  }, []);

  const handleDeleteElement = useCallback((id: string) => {
    setElements(prev => prev.filter(el => el.id !== id));
    if (selectedElementId === id) {
        setSelectedElementId(null);
    }
  }, [selectedElementId]);
  
  const handleReorderElements = (dragId: string, dropId: string) => {
    setElements(prev => {
      const dragIndex = prev.findIndex(el => el.id === dragId);
      const dropIndex = prev.findIndex(el => el.id === dropId);
      if (dragIndex === -1 || dropIndex === -1) return prev;
      
      const newElements = [...prev];
      const [draggedItem] = newElements.splice(dragIndex, 1);
      newElements.splice(dropIndex, 0, draggedItem);
      return newElements;
    });
  };

  const handleStop = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    setIsPlaying(false);
  }, []);

  const handlePlay = () => {
    playbackStartTimeRef.current = performance.now() - playbackTime * 1000;
    setIsPlaying(true);
    setSelectedElementId(null);

    const animate = (time: number) => {
        const elapsedTime = (time - playbackStartTimeRef.current) / 1000;
        
        if (elapsedTime >= totalDuration) {
            setPlaybackTime(totalDuration);
            handleStop();
            return;
        }
        
        setPlaybackTime(elapsedTime);
        animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);
  };

  const handleSaveProject = () => {
    const projectData = {
      elements,
      cameraKeyframes,
      canvasColor,
      handSettings,
      version: 2,
    };
    const jsonString = JSON.stringify(projectData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-animation-project.wba';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setIsPreviewModalOpen(false);
  };

  const handleLoadProject = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const result = e.target?.result as string;
        const projectData = JSON.parse(result);

        // Basic validation
        if (projectData && Array.isArray(projectData.elements) && Array.isArray(projectData.cameraKeyframes) && projectData.canvasColor) {
          setElements(projectData.elements);
          setCameraKeyframes(projectData.cameraKeyframes);
          setCanvasColor(projectData.canvasColor);
          if (projectData.handSettings) {
            setHandSettings(projectData.handSettings);
          }
          setPlaybackTime(0);
          setSelectedElementId(null);
        } else {
          alert('Invalid project file format.');
        }
      } catch (error) {
        console.error("Error loading project file:", error);
        alert('Failed to load project file. It may be corrupted.');
      }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset file input
  };
  
  // FIX: Create a handler to update hand settings that merges partial updates.
  const handleUpdateHandSettings = useCallback((updates: Partial<HandSettings>) => {
    setHandSettings(prev => ({ ...prev, ...updates }));
  }, []);

  const selectedElement = elements.find(el => el.id === selectedElementId) || null;

  return (
    <div className="h-screen w-screen flex flex-col bg-gray-200 text-gray-800">
        <AudioController elements={elements} playbackTime={playbackTime} isPlaying={isPlaying} />
        <div className="flex flex-1 overflow-hidden">
            <Toolbar 
                onAddElement={handleAddElement}
                selectedElement={selectedElement}
                onUpdateElement={handleUpdateElement}
                onDeleteElement={handleDeleteElement}
                onPlay={handlePlay}
                onStop={() => { handleStop(); setPlaybackTime(0); }}
                onPreview={() => setIsPreviewModalOpen(true)}
                onLoadProject={handleLoadProject}
                isPlaying={isPlaying}
                canvasColor={canvasColor}
                setCanvasColor={setCanvasColor}
                handSettings={handSettings}
                onUpdateHandSettings={handleUpdateHandSettings}
            />
            <main className="flex-1 flex flex-col">
              <Canvas 
                  ref={canvasToCaptureRef}
                  elements={elements}
                  selectedElementId={selectedElementId}
                  onSelectElement={setSelectedElementId}
                  onUpdateElement={handleUpdateElement}
                  playbackTime={playbackTime}
                  canvasColor={canvasColor}
                  cameraTransform={cameraTransform}
                  handSettings={handSettings}
              />
            </main>
        </div>
        <div 
          {...resizerProps} 
          className="w-full h-1 bg-gray-400 hover:bg-blue-500 cursor-row-resize transition-colors"
        />
        <Timeline
          elements={elements}
          cameraKeyframes={cameraKeyframes}
          setCameraKeyframes={setCameraKeyframes}
          selectedElementId={selectedElementId}
          onSelectElement={setSelectedElementId}
          onUpdateElement={handleUpdateElement}
          onReorderElements={handleReorderElements}
          playbackTime={playbackTime}
          setPlaybackTime={setPlaybackTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          height={timelineHeight}
        />
        {isPreviewModalOpen && (
            <PreviewModal
                elements={elements}
                cameraKeyframes={cameraKeyframes}
                totalDuration={totalDuration}
                canvasColor={canvasColor}
                onClose={() => setIsPreviewModalOpen(false)}
                onSaveProject={handleSaveProject}
                handSettings={handSettings}
            />
        )}
    </div>
  );
};

export default App;