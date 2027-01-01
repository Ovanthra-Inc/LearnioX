import asyncio
import hashlib
import logging
import mimetypes
import os
import re
import shutil
import uuid
from pathlib import Path
from typing import List, Optional, Tuple
from uuid import UUID
from fastapi import UploadFile
from fastapi.responses import FileResponse as FastAPIFileResponse, RedirectResponse, StreamingResponse
from sqlalchemy import Text, cast, select
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger("server-service.storage")

from app.core.config import settings
from app.core.exceptions import (
    AppException,
    BadRequestException,
    ForbiddenException,
    NotFoundException,
    ValidationException,
)
from app.repositories.storage_repository import StorageRepository
from app.services.storage_provider import get_storage_provider, StorageProvider
from app.schemas.storage import (
    FileListResponse,
    FileResponse,
    FolderResponse,
    MultiUploadResponse,
    StorageStatistics,
    StorageUsageResponse,
)

# Upload categories and subdirectories
ALLOWED_EXTENSIONS = {
    "image": {"jpg", "jpeg", "png", "webp"},
    "video": {"mp4", "mov", "mkv", "webm"},
    "pdf": {"pdf"},
    "doc": {"doc", "docx", "xlsx", "pptx", "zip", "txt"},
    "audio": {"wav", "mp3", "ogg", "m4a", "webm"},
    "attachment": {
        "jpg", "jpeg", "png", "webp", "mp4", "mov", "mkv", "webm",
        "pdf", "doc", "docx", "xlsx", "pptx", "zip", "txt", "md",
        "csv", "py", "ts", "tsx", "js", "jsx", "json", "css", "sql",
        "sh", "yaml", "yml", "wav", "mp3", "ogg", "m4a",
    },
}

SIZE_LIMITS = {
    "image": 10 * 1024 * 1024,        # 10 MB
    "pdf": 100 * 1024 * 1024,         # 100 MB
    "doc": 200 * 1024 * 1024,         # 200 MB
    "video": 500 * 1024 * 1024,       # 500 MB (aligned with nginx client_max_body_size)
    "audio": 100 * 1024 * 1024,
    "attachment": 200 * 1024 * 1024,
}

# MED-05: Magic-byte signatures for MIME validation (extension → expected header bytes)
MAGIC_BYTES: dict = {
    "jpg": [(0, b"\xff\xd8\xff")],
    "jpeg": [(0, b"\xff\xd8\xff")],
    "png": [(0, b"\x89PNG\r\n\x1a\n")],
    "webp": [(0, b"RIFF"), (8, b"WEBP")],
    "pdf": [(0, b"%PDF")],
    "mp4": [(4, b"ftyp")],
    "zip": [(0, b"PK\x03\x04")],
}

# Maximum number of files per batch upload (HIGH-10)
MAX_BATCH_FILES = 20

# Chunk size for streaming file writes (HIGH-02) — 1 MB
_CHUNK_SIZE = 1 * 1024 * 1024

# Allowed folder pattern — alphanumerics, slashes, underscores, hyphens only (CRIT-03)
_SAFE_FOLDER_RE = re.compile(r"^[a-zA-Z0-9_\-/]+$")


class StorageService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = StorageRepository(db)
        self.provider = get_storage_provider()
        self.base_upload_dir = Path(settings.UPLOAD_DIR).resolve()
        self._ensure_directories()

    def _ensure_directories(self) -> None:
        subdirs = [
            "avatars",
            "institutions/logos",
            "institutions/banners",
            "courses/thumbnails",
            "videos",
            "pdfs",
            "attachments",
            "files",
            "temp",
            "trash",
            "hls",
        ]
        for sub in subdirs:
            (self.base_upload_dir / sub).mkdir(parents=True, exist_ok=True)

    # ─── CRIT-03: Path-traversal-safe folder sanitization ────────────────────
    def _sanitize_folder(self, folder: str) -> str:
        """
        Validates that `folder` cannot escape the base upload directory.

        Raises ValidationException if the folder name contains suspicious
        characters or resolves outside the upload root.
        """
        folder = folder.strip().strip("/")
        if not folder:
            folder = "files"

        if not _SAFE_FOLDER_RE.match(folder):
            raise ValidationException(
                message="Invalid folder name. Only letters, digits, hyphens, underscores, and forward slashes are allowed.",
                error_code="INVALID_FOLDER_NAME",
            )

        # Resolve and assert the path stays within the upload root
        resolved = (self.base_upload_dir / folder).resolve()
        if not str(resolved).startswith(str(self.base_upload_dir)):
            raise ValidationException(
                message="Folder path escape detected. Access denied.",
                error_code="PATH_TRAVERSAL_DETECTED",
            )

        return folder

    def _get_extension(self, filename: str) -> str:
        parts = filename.rsplit(".", 1)
        return parts[1].lower() if len(parts) > 1 else ""

    def _validate_extension(
        self,
        filename: str,
        category: Optional[str] = None,
    ) -> str:
        ext = self._get_extension(filename)
        if not ext:
            raise ValidationException(
                message="File must have an extension", error_code="MISSING_EXTENSION"
            )

        if category:
            allowed = ALLOWED_EXTENSIONS.get(category)
            if not allowed:
                raise ValidationException(
                    message=f"Unsupported upload category '{category}'",
                    error_code="INVALID_UPLOAD_CATEGORY",
                )
            if ext not in allowed:
                raise ValidationException(
                    message=f"Invalid extension '.{ext}' for category '{category}'. Allowed: {', '.join(allowed)}",
                    error_code="INVALID_EXTENSION",
                )

        return ext

    def _validate_size(self, size: int, category: Optional[str] = None) -> None:
        if category:
            limit = SIZE_LIMITS.get(category)
            if limit and size > limit:
                raise ValidationException(
                    message=f"File size exceeds category limit ({limit // (1024*1024)} MB)",
                    error_code="FILE_TOO_LARGE",
                )

    def _validate_file(
        self,
        filename: str,
        size: int,
        category: Optional[str] = None,
    ) -> str:
        ext = self._validate_extension(filename, category=category)
        self._validate_size(size, category=category)
        return ext

    # MED-05: Validate magic bytes against declared extension
    def _validate_magic_bytes(self, header_bytes: bytes, ext: str) -> None:
        """Reads up to 12 bytes already in memory and checks against known signatures."""
        signatures = MAGIC_BYTES.get(ext)
        if not signatures:
            return  # No known signature for this extension — skip check

        for offset, magic in signatures:
            end = offset + len(magic)
            if len(header_bytes) < end or header_bytes[offset:end] != magic:
                raise ValidationException(
                    message=f"File content does not match declared extension '.{ext}'. Possible MIME spoofing.",
                    error_code="MIME_MISMATCH",
                )

    # HIGH-02: Stream file to disk in chunks — avoids loading entire file into RAM
    async def _save_upload_to_disk(
        self, upload_file: UploadFile, folder: str, category: Optional[str] = None
    ) -> Tuple[str, str, int, str, str, str, str]:
        """
        Streams `upload_file` to disk using _CHUNK_SIZE chunks after validating
        category/extension, declared size, and magic bytes before persistence.

        Returns:
            (original_name, stored_name, total_size_bytes, relative_path,
             sha256_checksum, mime_type, extension)
        """
        original_name = upload_file.filename or "unnamed_file"
        ext = self._validate_extension(original_name, category=category)
        max_size = SIZE_LIMITS.get(category) if category else None
        declared_size = getattr(upload_file, "size", None)
        if declared_size is not None and max_size is not None and declared_size > max_size:
            raise ValidationException(
                message=f"File size exceeds category limit ({max_size // (1024*1024)} MB)",
                error_code="FILE_TOO_LARGE",
            )

        stored_name = f"{uuid.uuid4()}{'.' + ext if ext else ''}"

        total_size, checksum, header_bytes = await self.provider.save_stream(
            upload_file=upload_file,
            folder=folder,
            stored_name=stored_name,
            chunk_size=_CHUNK_SIZE,
            max_size=max_size,
            header_validator=lambda hdr: self._validate_magic_bytes(hdr, ext),
        )

        # Defense-in-depth verification
        self._validate_magic_bytes(header_bytes, ext)

        checksum = checksum
        relative_path = str(Path(folder) / stored_name).replace("\\", "/")
        # Derive MIME from the filename extension; never trust the client header.
        mime_type = mimetypes.guess_type(original_name)[0] or "application/octet-stream"
        if ext in {"py", "ts", "tsx", "js", "jsx", "json", "css", "sql", "sh", "yaml", "yml", "md"}:
            mime_type = "text/plain"

        return original_name, stored_name, total_size, relative_path, checksum, mime_type, ext

    async def upload_file(
        self,
        upload_file: UploadFile,
        user_id: UUID,
        folder: str = "files",
        is_public: bool = False,
        category: Optional[str] = None,
    ) -> FileResponse:
        # CRIT-03: Sanitize folder path before any disk operation
        folder = self._sanitize_folder(folder)
        category = category or "attachment"

        # Validate category and extension before reading/persisting any bytes
        orig_name = upload_file.filename or "unnamed_file"
        self._validate_extension(orig_name, category=category)
        declared_size = getattr(upload_file, "size", None)
        if declared_size is not None:
            self._validate_size(declared_size, category=category)

        # HIGH-02: Stream the file to disk/cloud storage in 1MB chunks (memory bounded <50MB)
        rel_path = None
        try:
            (
                orig_name, stored_name, size, rel_path, checksum, mime_type, ext,
            ) = await self._save_upload_to_disk(upload_file, folder=folder, category=category)

            # Defense-in-depth check of final streamed size
            self._validate_file(orig_name, size, category=category)
        except Exception:
            if rel_path:
                await self.provider.delete_file(rel_path)
            raise

        record = await self.repo.create_file(
            original_name=orig_name,
            stored_name=stored_name,
            extension=ext,
            mime_type=mime_type,
            size=size,
            path=rel_path,
            folder=folder,
            uploaded_by=user_id,
            checksum=checksum,
            is_public=is_public,
        )

        # CRIT-01: Enqueue background adaptive HLS transcoding for video files
        if category == "video" or (mime_type and mime_type.startswith("video/")):
            try:
                from app.core.task_queue import get_task_queue
                tq = get_task_queue()
                await tq.enqueue("transcode_video_to_hls", file_id=str(record.id), input_path=record.path)
            except Exception as e:
                logger.warning(f"Could not enqueue HLS transcoding for file {record.id}: {e}")

        return FileResponse.model_validate(record).model_copy(
            update={"url": f"/api/v1/storage/files/{record.id}/preview"}
        )

    async def _authorize_file_access(self, record, file_id: UUID, user_id: Optional[UUID]) -> None:
        public_folders = {"avatars", "institutions/logos", "institutions/banners", "courses/thumbnails"}
        if (user_id and record.uploaded_by == user_id) or record.is_public or record.folder in public_folders:
            return

        from app.models.curriculum import LessonContent, LessonResource
        from app.services.access_service import AccessService

        content_res = await self.db.execute(
            select(LessonContent.lesson_id).where(LessonContent.file_id == file_id)
        )
        lesson_id = content_res.scalars().first()
        if not lesson_id:
            resource_res = await self.db.execute(
                select(LessonResource.lesson_id).where(LessonResource.file_id == file_id)
            )
            lesson_id = resource_res.scalars().first()
        if lesson_id:
            access = await AccessService(self.db).can_access_lesson(lesson_id, user_id=user_id)
            if access.allowed:
                return

        from app.models.community import CommunityMessage
        from app.models.user import User
        from app.services.community_service import CommunityService

        message_res = await self.db.execute(
            select(CommunityMessage.channel_id).where(
                CommunityMessage.attachments.is_not(None),
                cast(CommunityMessage.attachments, Text).ilike(f"%{file_id}%"),
                CommunityMessage.is_deleted.is_(False),
            ).distinct()
        )
        channel_ids = message_res.scalars().all()
        if channel_ids:
            user = None
            if user_id:
                user_res = await self.db.execute(select(User).where(User.id == user_id))
                user = user_res.scalars().first()
            community_service = CommunityService(self.db)
            for channel_id in channel_ids:
                channel_data = await community_service.repo.get_channel_by_id(
                    channel_id, user_id=user_id
                )
                if not channel_data:
                    continue
                try:
                    await community_service.verify_read_access(channel_data[0], user)
                    return
                except AppException:
                    continue

        raise ForbiddenException(message="Access denied to file", error_code="FILE_ACCESS_DENIED")

    async def upload_multiple(
        self,
        files: List[UploadFile],
        user_id: UUID,
        folder: str = "files",
        is_public: bool = False,
    ) -> MultiUploadResponse:
        # HIGH-10: Enforce maximum batch size
        if len(files) > MAX_BATCH_FILES:
            raise ValidationException(
                message=f"Batch upload is limited to {MAX_BATCH_FILES} files per request.",
                error_code="BATCH_LIMIT_EXCEEDED",
            )

        uploaded = []
        failed = []

        for f in files:
            try:
                res = await self.upload_file(
                    upload_file=f, user_id=user_id, folder=folder, is_public=is_public
                )
                uploaded.append(res)
            except Exception as e:
                failed.append(f"{f.filename}: {str(e)}")

        return MultiUploadResponse(uploaded=uploaded, failed=failed)

    async def get_file_metadata(self, file_id: UUID, user_id: UUID) -> FileResponse:
        record = await self.repo.get_file_by_id(file_id, user_id=user_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        return FileResponse.model_validate(record)

    async def list_files(
        self,
        user_id: UUID,
        page: int = 1,
        limit: int = 20,
        folder: Optional[str] = None,
        mime: Optional[str] = None,
        extension: Optional[str] = None,
        search: Optional[str] = None,
        sort: str = "desc",
        is_deleted: bool = False,
    ) -> FileListResponse:
        items, total = await self.repo.list_files(
            user_id=user_id,
            page=page,
            limit=limit,
            folder=folder,
            mime=mime,
            extension=extension,
            search=search,
            sort=sort,
            is_deleted=is_deleted,
        )
        file_responses = [FileResponse.model_validate(f) for f in items]
        return FileListResponse(
            total=total, page=page, limit=limit, items=file_responses
        )

    async def download_file(self, file_id: UUID, user_id: UUID) -> FastAPIFileResponse:
        record = await self.repo.get_file_by_id(file_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        await self._authorize_file_access(record, file_id, user_id)

        # Remote object stores may return a time-limited signed URL. Local
        # storage always streams through this authorized route.
        redirect_url = await self.provider.get_download_url(
            record.path, filename=record.original_name, disposition="attachment"
        )
        if redirect_url:
            return RedirectResponse(url=redirect_url, status_code=307)

        full_path = self.base_upload_dir / record.path
        if not full_path.exists():
            raise NotFoundException(
                message="File content missing on disk", error_code="FILE_CONTENT_MISSING"
            )

        return FastAPIFileResponse(
            path=str(full_path),
            filename=record.original_name,
            media_type=record.mime_type,
            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
        )

    async def preview_file(self, file_id: UUID, user_id: Optional[UUID] = None) -> FastAPIFileResponse:
        record = await self.repo.get_file_by_id(file_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        await self._authorize_file_access(record, file_id, user_id)

        # Remote object stores may return a time-limited signed URL. Local
        # storage always streams through this authorized route.
        redirect_url = await self.provider.get_download_url(
            record.path, filename=record.original_name, disposition="inline"
        )
        if redirect_url:
            return RedirectResponse(url=redirect_url, status_code=307)

        full_path = self.base_upload_dir / record.path
        if not full_path.exists():
            raise NotFoundException(
                message="File content missing on disk", error_code="FILE_CONTENT_MISSING"
            )

        return FastAPIFileResponse(
            path=str(full_path),
            media_type=record.mime_type,
            filename=record.original_name,
            content_disposition_type=(
                "attachment"
                if record.extension.lower() in {"html", "htm", "xhtml", "svg", "xml", "js", "jsx"}
                else "inline"
            ),
            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
        )

    async def get_hls_stream(
        self,
        file_id: UUID,
        segment: Optional[str] = None,
        user_id: Optional[UUID] = None,
    ) -> FastAPIFileResponse:
        """
        CRIT-01: Serve adaptive HLS stream (.m3u8 playlist or .ts segments).
        Falls back to byte-range MP4 preview if HLS transcoding is not completed yet.
        """
        record = await self.repo.get_file_by_id(file_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")

        hls_dir = self.base_upload_dir / "hls" / str(file_id)
        target_name = segment if segment else "master.m3u8"
        if segment and (
            Path(segment).name != segment
            or segment in {".", ".."}
            or "/" in segment
            or "\\" in segment
        ):
            raise ValidationException(
                message="Invalid HLS segment path", error_code="INVALID_HLS_SEGMENT"
            )
        target_path = hls_dir / target_name

        if hls_dir.exists() and target_path.exists():
            await self._authorize_file_access(record, file_id, user_id)
            media_type = "application/vnd.apple.mpegurl" if target_name.endswith(".m3u8") else "video/mp2t"
            return FastAPIFileResponse(
                path=str(target_path),
                media_type=media_type,
                headers={
                    "Cache-Control": "private, no-store",
                    "Access-Control-Allow-Origin": "*",
                    "X-Content-Type-Options": "nosniff",
                },
            )

        # Graceful fallback to byte-range preview stream
        return await self.preview_file(file_id, user_id=user_id)

    async def update_metadata(
        self, file_id: UUID, user_id: UUID, update_dict: dict
    ) -> FileResponse:
        record = await self.repo.get_file_by_id(file_id, user_id=user_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        if record.uploaded_by != user_id:
            raise ForbiddenException(
                message="Only file owner can update metadata", error_code="FORBIDDEN"
            )

        updated = await self.repo.update_file(record, update_dict)
        return FileResponse.model_validate(updated)

    async def rename_file(self, file_id: UUID, user_id: UUID, new_name: str) -> FileResponse:
        return await self.update_metadata(file_id, user_id, {"original_name": new_name})

    async def move_file(self, file_id: UUID, user_id: UUID, target_folder: str) -> FileResponse:
        # CRIT-03: Sanitize target folder before moving
        target_folder = self._sanitize_folder(target_folder)

        record = await self.repo.get_file_by_id(file_id, user_id=user_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        if record.uploaded_by != user_id:
            raise ForbiddenException(message="Permission denied", error_code="FORBIDDEN")

        old_path = self.base_upload_dir / record.path
        target_dir = self.base_upload_dir / target_folder
        target_dir.mkdir(parents=True, exist_ok=True)
        new_path = target_dir / record.stored_name

        if old_path.exists():
            await asyncio.to_thread(shutil.move, str(old_path), str(new_path))

        new_rel_path = str(Path(target_folder) / record.stored_name).replace("\\", "/")
        updated = await self.repo.update_file(
            record, {"folder": target_folder, "path": new_rel_path}
        )
        return FileResponse.model_validate(updated)

    async def soft_delete(self, file_id: UUID, user_id: UUID) -> None:
        record = await self.repo.get_file_by_id(file_id, user_id=user_id)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        if record.uploaded_by != user_id:
            raise ForbiddenException(message="Permission denied", error_code="FORBIDDEN")

        await self.repo.soft_delete(file_id)

    async def restore_file(self, file_id: UUID, user_id: UUID) -> FileResponse:
        record = await self.repo.get_file_by_id(file_id, user_id=user_id, include_deleted=True)
        if not record or not record.is_deleted:
            raise NotFoundException(
                message="File not found in trash", error_code="FILE_NOT_IN_TRASH"
            )
        if record.uploaded_by != user_id:
            raise ForbiddenException(message="Permission denied", error_code="FORBIDDEN")

        await self.repo.restore(file_id)
        return FileResponse.model_validate(record)

    async def force_delete(self, file_id: UUID, user_id: UUID) -> None:
        record = await self.repo.get_file_by_id(file_id, user_id=user_id, include_deleted=True)
        if not record:
            raise NotFoundException(message="File not found", error_code="FILE_NOT_FOUND")
        if record.uploaded_by != user_id:
            raise ForbiddenException(message="Permission denied", error_code="FORBIDDEN")

        await self.provider.delete_file(record.path)
        await self.repo.force_delete(file_id)

    # Folder operations
    async def create_folder(
        self, name: str, user_id: UUID, parent_id: Optional[UUID] = None
    ) -> FolderResponse:
        folder = await self.repo.create_folder(name=name, created_by=user_id, parent_id=parent_id)
        return FolderResponse.model_validate(folder)

    async def list_folders(self, user_id: UUID) -> List[FolderResponse]:
        folders = await self.repo.list_folders(user_id=user_id)
        return [FolderResponse.model_validate(f) for f in folders]

    async def update_folder(
        self, folder_id: UUID, user_id: UUID, name: str
    ) -> FolderResponse:
        folder = await self.repo.get_folder_by_id(folder_id)
        if not folder or folder.created_by != user_id:
            raise NotFoundException(message="Folder not found", error_code="FOLDER_NOT_FOUND")
        updated = await self.repo.update_folder_name(folder_id, name)
        return FolderResponse.model_validate(updated)

    async def delete_folder(self, folder_id: UUID, user_id: UUID) -> None:
        folder = await self.repo.get_folder_by_id(folder_id)
        if not folder or folder.created_by != user_id:
            raise NotFoundException(message="Folder not found", error_code="FOLDER_NOT_FOUND")
        await self.repo.delete_folder(folder_id)

    # Metrics & Stats
    async def get_usage(self, user_id: UUID) -> StorageUsageResponse:
        metrics = await self.repo.get_usage_metrics(user_id=user_id)
        return StorageUsageResponse(**metrics)

    async def get_statistics(self) -> StorageStatistics:
        stats = await self.repo.get_statistics()
        return StorageStatistics(**stats)


async def transcode_video_to_hls(file_id: str, input_path: str):
    """
    CRIT-01 Background worker task: Transcodes video file into adaptive HLS (.m3u8 + .ts segments).
    Saves multi-bitrate playlist to uploads/hls/{file_id}/master.m3u8.
    """
    base_dir = Path(settings.UPLOAD_DIR).resolve()
    src_file = base_dir / input_path
    if not src_file.exists():
        logger.warning(f"HLS Transcoding skipped: source file {src_file} does not exist.")
        return

    hls_dir = base_dir / "hls" / str(file_id)
    hls_dir.mkdir(parents=True, exist_ok=True)
    master_m3u8 = hls_dir / "master.m3u8"

    ffmpeg_bin = shutil.which("ffmpeg")
    if ffmpeg_bin:
        cmd = [
            ffmpeg_bin,
            "-i", str(src_file),
            "-c:v", "libx264",
            "-crf", "23",
            "-preset", "veryfast",
            "-c:a", "aac",
            "-b:a", "128k",
            "-hls_time", "6",
            "-hls_playlist_type", "vod",
            "-hls_segment_filename", str(hls_dir / "segment_%03d.ts"),
            "-f", "hls",
            str(master_m3u8),
            "-y",
        ]
        proc = None
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            _, stderr = await asyncio.wait_for(proc.communicate(), timeout=120.0)
            if proc.returncode == 0:
                logger.info(f"HLS Transcoding completed for video {file_id}: {master_m3u8}")
                return
            logger.warning(f"FFmpeg transcoding exited with {proc.returncode}: {stderr.decode('utf-8', errors='ignore')[:300]}")
        except asyncio.TimeoutError:
            logger.warning(f"FFmpeg transcoding timed out after 120s for video {file_id}")
            if proc is not None and proc.returncode is None:
                proc.kill()
                await proc.wait()
        except Exception as e:
            logger.warning(f"FFmpeg execution failed: {e}")
            if proc is not None and proc.returncode is None:
                proc.kill()
                await proc.wait()

    # Fallback VOD playlist wrapper referencing preview stream
    try:
        with open(master_m3u8, "w", encoding="utf-8") as f:
            f.write("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n")
            f.write(f"#EXTINF:10.0,\n/api/v1/storage/files/{file_id}/preview\n")
            f.write("#EXT-X-ENDLIST\n")
        logger.info(f"Generated HLS VOD playlist manifest fallback for file {file_id}")
    except Exception as e:
        logger.warning(f"Failed to generate fallback HLS playlist: {e}")
