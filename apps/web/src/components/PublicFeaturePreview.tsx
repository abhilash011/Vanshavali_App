import { Icon } from './Icons';
import type { IconName } from './Icons';
import './public-feature-preview.css';

type PreviewKind = 'family-tree' | 'community' | 'match';

const previewCaptions = {
  'family-tree': { title: 'Family Tree Explorer preview', icon: 'sprout' },
  community: { title: 'Example community posts', icon: 'people' },
  match: { title: 'Planned Match experience', icon: 'link' },
} as const;

const generations = [
  { label: 'Grandparents', icon: 'people' },
  { label: 'Parents', icon: 'users' },
  { label: 'Children', icon: 'sprout' },
] as const;

const communityPosts = [
  { category: 'Milestone', title: 'A graduation to celebrate', icon: 'book' },
  { category: 'Invitation', title: 'Sunday lunch together', icon: 'invite' },
  { category: 'Family memory', title: 'A recipe to pass down', icon: 'sprout' },
] as const;

const matchSteps = [
  { label: 'Opt in as a verified adult', icon: 'shield' },
  { label: 'Express interest privately', icon: 'lock' },
  { label: 'Start a conversation after mutual interest', icon: 'link' },
] as const;

function PreviewIcon({ name }: { name: IconName }) {
  return <span className="public-preview-icon"><Icon name={name} /></span>;
}

export function PublicFeaturePreview({ kind }: { kind: PreviewKind }) {
  const { title, icon } = previewCaptions[kind];

  return (
    <figure className={`public-feature-preview public-feature-preview--${kind}`}>
      <figcaption id={kind === 'family-tree' ? 'example-tree-caption' : undefined}>
        <Icon name={icon} />
        <span>{title}</span>
      </figcaption>

      {kind === 'family-tree' && (
        <ol className="public-preview-tree" aria-label="Example generations, oldest to youngest">
          {generations.map(({ label, icon: generationIcon }) => (
            <li key={label}>
              <PreviewIcon name={generationIcon} />
              <span>{label}</span>
            </li>
          ))}
        </ol>
      )}

      {kind === 'community' && (
        <ul className="public-preview-posts">
          {communityPosts.map(({ title: postTitle, category, icon: postIcon }) => (
            <li key={postTitle}>
              <PreviewIcon name={postIcon} />
              <span className="public-preview-category">{category}</span>
              <strong>{postTitle}</strong>
            </li>
          ))}
        </ul>
      )}

      {kind === 'match' && (
        <ol className="public-preview-steps">
          {matchSteps.map(({ label, icon: stepIcon }) => (
            <li key={label}>
              <PreviewIcon name={stepIcon} />
              <span>{label}</span>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}
