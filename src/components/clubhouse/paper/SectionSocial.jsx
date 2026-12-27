import { FT_EMOJIS } from '../../../hooks/useClubhouseFrontpage';
import { LettersPanel, ReactionStrip } from './FrontpageInteractive';
import { FT_INK, FT_RULE, FT_MUTE, FT_MONO, FT_SERIF } from './palette';

// Under each piece: reactions and letters. `ft` is what useClubhouseFrontpage gives, plus `members` and `isOwner`.
export default function SectionSocial({ sectionKey, ft }) {
  return (
    <>
      <ReactionStrip
        sectionKey={sectionKey}
        toggleReaction={ft.toggleReaction}
        getReactionCounts={ft.getReactionCounts}
        isMyReaction={ft.isMyReaction}
        EMOJIS={FT_EMOJIS}
        ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO}
      />
      <LettersPanel
        sectionKey={sectionKey}
        addComment={ft.addComment}
        getComments={ft.getComments}
        deleteComment={ft.deleteComment}
        members={ft.members}
        currentUserId={ft.myId}
        isOwner={ft.isOwner}
        ftInk={FT_INK} ftRule={FT_RULE} ftMute={FT_MUTE} ftMono={FT_MONO} ftSerif={FT_SERIF}
      />
    </>
  );
}
