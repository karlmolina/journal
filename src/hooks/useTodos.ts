import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";

// Something to do, and when it was ticked off.
export interface Todo {
  id: string;
  title: string;
  done_at: string | null;
  created_at: string;
}

const CACHE_KEY = "todos";
const TABLE = "todos";

// Oldest first, so the list stays where you put things.
const sortTodos = (todos: Todo[]) =>
  [...todos].sort((a, b) => a.created_at.localeCompare(b.created_at));

export default function useTodos(userId?: string) {
  const [todos, setTodos] = useState<Todo[]>(() =>
    userId ? readUserCache<Todo[]>(CACHE_KEY, userId, []) : [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeUserCache(CACHE_KEY, userId, todos);
  }, [userId, todos]);

  const fail = useCallback((message: string, err: unknown) => {
    reportError(err, message);
    setError(message);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("id, title, done_at, created_at")
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        if (error) return fail("Couldn't load your to-dos.", error);
        setTodos((data as Todo[]).filter(notDeleted(TABLE)));
      });
    return () => {
      cancelled = true;
    };
  }, [userId, fail]);

  const addTodo = useCallback(
    async (title: string) => {
      const todo: Todo = {
        id: crypto.randomUUID(),
        title: title.trim(),
        done_at: null,
        created_at: new Date().toISOString(),
      };
      setError(null);
      setTodos((prev) => sortTodos([...prev, todo]));
      const { error } = await supabase
        .from(TABLE)
        .insert({ id: todo.id, title: todo.title });
      if (error) {
        setTodos((prev) => prev.filter((t) => t.id !== todo.id));
        fail("Couldn't save your to-do.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const updateTodo = useCallback(
    async (todo: Todo, changes: Partial<Pick<Todo, "title" | "done_at">>) => {
      setError(null);
      setTodos((prev) =>
        prev.map((t) => (t.id === todo.id ? { ...t, ...changes } : t)),
      );
      const { error } = await supabase
        .from(TABLE)
        .update(changes)
        .eq("id", todo.id);
      if (error) {
        setTodos((prev) => prev.map((t) => (t.id === todo.id ? todo : t)));
        fail("Couldn't save your to-do.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const toggleTodo = useCallback(
    (todo: Todo) =>
      updateTodo(todo, {
        done_at: todo.done_at ? null : new Date().toISOString(),
      }),
    [updateTodo],
  );

  const removeTodos = useCallback(
    (gone: Todo[]) => {
      if (gone.length === 0) return;
      const ids = new Set(gone.map((t) => t.id));
      setTodos((prev) => prev.filter((t) => !ids.has(t.id)));
      queueDelete({
        message:
          gone.length === 1 ? "To-do deleted" : `${gone.length} to-dos deleted`,
        rows: gone.map((t) => `${TABLE}:${t.id}`),
        commit: () =>
          supabase
            .from(TABLE)
            .delete()
            .in("id", [...ids]),
        undo: () =>
          setTodos((prev) =>
            sortTodos([...gone, ...prev.filter((t) => !ids.has(t.id))]),
          ),
        onError: (err) => fail("Couldn't delete that.", err),
      });
    },
    [fail],
  );

  return {
    todos,
    loading,
    error,
    dismissError: () => setError(null),
    addTodo,
    updateTodo,
    toggleTodo,
    removeTodos,
  };
}
