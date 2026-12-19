// Opens an idea from anywhere in the new shell. Idea pages render from the home
// feed, so go home first, then select the idea (fetching it if it isn't loaded).
import { useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { useAppContext } from '../context/AppContext';

export default function useOpenIdea() {
    const { ideas, setSelectedIdea, setCurrentPage, setSelectedProfileUserId } = useAppContext();
    return useCallback(async (ideaOrId) => {
        const id = typeof ideaOrId === 'object' ? ideaOrId?.id : ideaOrId;
        if (!id) return false;
        let idea = (ideas || []).find((i) => String(i.id) === String(id));
        if (!idea && typeof ideaOrId === 'object' && ideaOrId.title) idea = ideaOrId;
        if (!idea) {
            const { data } = await supabase.from('ideas').select('*').eq('id', id).maybeSingle();
            if (data) idea = { ...data, type: data.category, body: data.markdown_body, author: data.author_name };
        }
        if (!idea) return false;
        setSelectedProfileUserId?.(null);
        setCurrentPage('home');
        setSelectedIdea(idea);
        return true;
    }, [ideas, setSelectedIdea, setCurrentPage, setSelectedProfileUserId]);
}
