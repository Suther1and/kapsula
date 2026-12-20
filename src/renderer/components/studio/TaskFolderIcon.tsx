import React from 'react';
import {
  BookOpen,
  Briefcase,
  Code,
  FolderSimple,
  Heart,
  House,
  Palette,
  RocketLaunch,
  Sparkle,
  Star,
  Target,
  Wrench,
} from '@phosphor-icons/react';
import { resolveTaskFolderIconId, type TaskFolderIconId } from '@shared/task-helpers';

export const TASK_FOLDER_ICON_KEYS: Record<
  TaskFolderIconId,
  | 'tasks.folders.icon.folder'
  | 'tasks.folders.icon.briefcase'
  | 'tasks.folders.icon.rocket'
  | 'tasks.folders.icon.house'
  | 'tasks.folders.icon.code'
  | 'tasks.folders.icon.star'
  | 'tasks.folders.icon.heart'
  | 'tasks.folders.icon.book'
  | 'tasks.folders.icon.target'
  | 'tasks.folders.icon.palette'
  | 'tasks.folders.icon.wrench'
  | 'tasks.folders.icon.sparkles'
> = {
  folder: 'tasks.folders.icon.folder',
  briefcase: 'tasks.folders.icon.briefcase',
  rocket: 'tasks.folders.icon.rocket',
  house: 'tasks.folders.icon.house',
  code: 'tasks.folders.icon.code',
  star: 'tasks.folders.icon.star',
  heart: 'tasks.folders.icon.heart',
  book: 'tasks.folders.icon.book',
  target: 'tasks.folders.icon.target',
  palette: 'tasks.folders.icon.palette',
  wrench: 'tasks.folders.icon.wrench',
  sparkles: 'tasks.folders.icon.sparkles',
};

interface TaskFolderIconProps {
  icon?: string | null;
  color?: string;
  className?: string;
  weight?: 'regular' | 'duotone' | 'fill' | 'bold';
}

export const TaskFolderIcon: React.FC<TaskFolderIconProps> = ({
  icon,
  color,
  className = 'w-3.5 h-3.5',
  weight = 'duotone',
}) => {
  const id = resolveTaskFolderIconId(icon);
  const style = color ? { color } : undefined;

  switch (id) {
    case 'briefcase':
      return <Briefcase weight={weight} className={className} style={style} />;
    case 'rocket':
      return <RocketLaunch weight={weight} className={className} style={style} />;
    case 'house':
      return <House weight={weight} className={className} style={style} />;
    case 'code':
      return <Code weight={weight} className={className} style={style} />;
    case 'star':
      return <Star weight={weight} className={className} style={style} />;
    case 'heart':
      return <Heart weight={weight} className={className} style={style} />;
    case 'book':
      return <BookOpen weight={weight} className={className} style={style} />;
    case 'target':
      return <Target weight={weight} className={className} style={style} />;
    case 'palette':
      return <Palette weight={weight} className={className} style={style} />;
    case 'wrench':
      return <Wrench weight={weight} className={className} style={style} />;
    case 'sparkles':
      return <Sparkle weight={weight} className={className} style={style} />;
    case 'folder':
    default:
      return <FolderSimple weight={weight} className={className} style={style} />;
  }
};
