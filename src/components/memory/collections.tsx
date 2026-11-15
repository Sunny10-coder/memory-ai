import { useState } from "react";
import { useMemory } from "@/lib/memory/store";
import { Screen, Thumb } from "./bits";
import { useNav } from "./nav";

export function CollectionsView() {
  const collections = useMemory((s) => s.collections);
  const memories = useMemory((s) => s.memories);
  const createCollection = useMemory((s) => s.createCollection);
  const nav = useNav();
  const [name, setName] = useState("");
  const alive = memories.filter((m) => !m.deletedAt);
  return (
    <Screen title="Collections">
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void createCollection(name).then((id) => {
            if (id) nav.push({ t: "collection", id });
            setName("");
          });
        }}
      >
        <input className="field" value={name} placeholder="Collection name" onChange={(e) => setName(e.target.value)} />
        <button className="cta" style={{ marginTop: 0 }} type="submit">
          Create
        </button>
      </form>
      {collections.length === 0 ? (
        <p className="hint">Collections automatically group and organise similar memories for you.</p>
      ) : (
        collections.map((collection) => {
          const count = alive.filter((m) => m.collectionIds.includes(collection.id)).length;
          return (
            <button key={collection.id} className="row group" onClick={() => nav.push({ t: "collection", id: collection.id })}>
              <span>{collection.name}</span>
              <span className="fine">{count}</span>
            </button>
          );
        })
      )}
    </Screen>
  );
}

export function CollectionView({ id }: { id: string }) {
  const collection = useMemory((s) => s.collections.find((c) => c.id === id));
  const memories = useMemory((s) => s.memories);
  const rename = useMemory((s) => s.renameCollection);
  const remove = useMemory((s) => s.deleteCollection);
  const merge = useMemory((s) => s.mergeCollections);
  const collections = useMemory((s) => s.collections);
  const nav = useNav();
  const [name, setName] = useState(collection?.name ?? "");
  const [merging, setMerging] = useState(false);
  if (!collection) {
    return (
      <Screen title="Collection">
        <p className="hint">This collection was removed.</p>
      </Screen>
    );
  }
  const items = memories.filter((m) => !m.deletedAt && m.collectionIds.includes(collection.id));
  return (
    <Screen title={collection.name}>
      <div className="stack">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="text-btn" onClick={() => void rename(collection.id, name)}>
          Rename
        </button>
        <button className="text-btn" onClick={() => setMerging((v) => !v)}>
          Merge into another
        </button>
        {merging
          ? collections
              .filter((c) => c.id !== collection.id)
              .map((c) => (
                <button key={c.id} className="row group" onClick={() => void merge(collection.id, c.id).then(() => nav.back())}>
                  {c.name}
                </button>
              ))
          : null}
        <button
          className="text-btn danger"
          onClick={() => {
            if (window.confirm(`Delete ${collection.name}? Memories stay saved.`)) {
              void remove(collection.id).then(() => nav.back());
            }
          }}
        >
          Delete collection
        </button>
        {items.map((memory) => (
          <button key={memory.id} className="mcard" onClick={() => nav.push({ t: "detail", id: memory.id })}>
            {memory.thumbId ? <Thumb id={memory.thumbId} /> : <div className="thumb" />}
            <span className="mbody">
              <h3>{memory.title}</h3>
              <p>{memory.summary}</p>
            </span>
          </button>
        ))}
        {items.length === 0 ? <p className="hint">No memories in this collection yet.</p> : null}
      </div>
    </Screen>
  );
}
