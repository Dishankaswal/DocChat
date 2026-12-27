// Supabase schema contract for the tables and RPCs the frontend
// uses. Hand-written and verified against setup-database.sql,
// setup-chats-table.sql and supabase/migrations/ (no Supabase CLI
// is available in this environment to generate it). Regenerate or
// re-verify whenever a migration changes these tables.
//
// citations is JSONB: the raw row type is Json; it becomes
// Citation[] only after sanitizeCitations at the repository
// boundary.
import type { ExtractionMethod, IngestionStatus, MessageRole } from './domain';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      file_uploads: {
        Row: {
          id: string;
          user_id: string;
          file_name: string;
          file_type: string;
          file_size: number;
          extracted_info: string;
          token_estimate: number | null;
          indexed_at: string | null;
          index_truncated: boolean;
          chunk_count: number;
          storage_path: string | null;
          page_count: number | null;
          ingestion_status: IngestionStatus;
          ingestion_error: string | null;
          extraction_method: ExtractionMethod | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          file_name: string;
          file_type: string;
          file_size: number;
          extracted_info: string;
          token_estimate?: number | null;
          indexed_at?: string | null;
          index_truncated?: boolean;
          chunk_count?: number;
          storage_path?: string | null;
          page_count?: number | null;
          ingestion_status?: IngestionStatus;
          ingestion_error?: string | null;
          extraction_method?: ExtractionMethod | null;
          created_at?: string | null;
        };
        Update: {
          file_name?: string;
          file_type?: string;
          file_size?: number;
          extracted_info?: string;
          token_estimate?: number | null;
          indexed_at?: string | null;
          index_truncated?: boolean;
          chunk_count?: number;
          storage_path?: string | null;
          page_count?: number | null;
          ingestion_status?: IngestionStatus;
          ingestion_error?: string | null;
          extraction_method?: ExtractionMethod | null;
        };
        Relationships: [];
      };
      chats: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: { title?: string; updated_at?: string | null };
        Relationships: [];
      };
      chat_messages: {
        Row: {
          id: string;
          chat_id: string;
          role: MessageRole;
          content: string;
          citations: Json;
          sequence: number;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          chat_id: string;
          role: MessageRole;
          content: string;
          citations?: Json;
          sequence?: number;
          created_at?: string | null;
        };
        Update: {
          role?: MessageRole;
          content?: string;
          citations?: Json;
          sequence?: number;
        };
        Relationships: [];
      };
      chat_files: {
        Row: { chat_id: string; file_id: string };
        Insert: { chat_id: string; file_id: string };
        Update: { chat_id?: string; file_id?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      replace_chat_messages: {
        Args: { p_chat_id: string; p_messages: Json };
        Returns: undefined;
      };
      blank_document_citations: {
        Args: { p_file_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
