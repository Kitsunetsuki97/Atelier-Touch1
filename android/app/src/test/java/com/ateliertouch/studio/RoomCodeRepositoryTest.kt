package com.ateliertouch.studio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RoomCodeRepositoryTest {

    @Test
    fun normalizeRoomCode_stripsInvalidCharsAndCapsAtSix() {
        assertEquals("AB12CD", RoomCodeRepository.normalizeRoomCode(" ab-12_cd99 "))
        assertEquals("XYZ", RoomCodeRepository.normalizeRoomCode("x!y@z"))
        assertTrue(RoomCodeRepository.isValidRoomCode("k7m-9p2"))
        assertFalse(RoomCodeRepository.isValidRoomCode("k7m9p"))
        assertEquals("K7M · 9P2", RoomCodeRepository.formatRoomCodeDisplay("k7m9p2"))
    }

    @Test
    fun generateHostCode_producesUnambiguousSixCharCode() {
        repeat(32) {
            val code = RoomCodeRepository.generateHostCode()
            assertEquals(RoomCodeRepository.ROOM_CODE_LENGTH, code.length)
            assertTrue(RoomCodeRepository.isValidRoomCode(code))
            assertFalse(code.contains('0'))
            assertFalse(code.contains('O'))
            assertFalse(code.contains('1'))
            assertFalse(code.contains('I'))
        }
    }

    @Test
    fun validateWssUrl_enforcesStrictWssSchemeAndSafety() {
        assertNull(RoomCodeRepository.validateWssUrl("wss://ateliertouch-collab.onrender.com/ws"))
        assertNull(RoomCodeRepository.validateWssUrl("wss://relay.example.com:8443/collab"))
        assertNotNull(RoomCodeRepository.validateWssUrl("ws://ateliertouch-collab.onrender.com/ws"))
        assertNotNull(RoomCodeRepository.validateWssUrl("https://ateliertouch-collab.onrender.com/ws"))
        assertNotNull(RoomCodeRepository.validateWssUrl("wss://user:pass@relay.example.com/ws"))
        assertNotNull(RoomCodeRepository.validateWssUrl("wss://bad host/ws"))
        assertNotNull(RoomCodeRepository.validateWssUrl(""))
    }

    @Test
    fun computeBackoffDelayMs_growsAndCapsAtMaxBackoff() {
        for (attempt in 1..10) {
            val delay = RoomCodeRepository.computeBackoffDelayMs(attempt)
            assertTrue("Delay must be >= 500ms", delay >= 500L)
            assertTrue("Delay must be <= MAX_BACKOFF_MS", delay <= RoomCodeRepository.MAX_BACKOFF_MS)
        }
    }

    @Test
    fun outboundFrameQueue_queuesStrokeBatchesAndCoalescesDirtyTiles() {
        val queue = OutboundFrameQueue(maxCapacity = 4)
        val batch1 = CollabFrame.StrokeBatch(
            batchId = "sb_1",
            layerId = 1,
            brushId = "pen",
            colorArgb = 0xFF141418.toInt(),
            size = 12f,
            opacity = 0.9f,
            hardness = 0.8f,
            points = floatArrayOf(10f, 20f, 0.7f, 30f, 40f, 0.8f),
            pointCount = 2,
        )
        val tileA1 = CollabFrame.TileDirty(layerId = 1, tileX = 2, tileY = 3, tileSize = 256, revision = 1L)
        val tileA2 = CollabFrame.TileDirty(layerId = 1, tileX = 2, tileY = 3, tileSize = 256, revision = 2L)
        val tileB = CollabFrame.TileDirty(layerId = 1, tileX = 3, tileY = 3, tileSize = 256, revision = 2L)
        val chatIgnored = CollabFrame.Chat(sender = "A", text = "hi", colorArgb = 0xFFE85D3F.toInt())

        assertTrue(queue.enqueue(batch1))
        assertTrue(queue.enqueue(tileA1))
        assertFalse("Duplicate 256x256 tile should coalesce", queue.enqueue(tileA2))
        assertTrue(queue.enqueue(tileB))
        assertFalse("Non-stroke/tile frames must not enter reconnect queue", queue.enqueue(chatIgnored))
        assertEquals(3, queue.size)

        val flushed = mutableListOf<CollabFrame>()
        val count = queue.drainTo { frame ->
            flushed.add(frame)
            true
        }
        assertEquals(3, count)
        assertTrue(queue.isEmpty)
        assertEquals(batch1, flushed[0])
        assertEquals(tileA1, flushed[1])
        assertEquals(tileB, flushed[2])
    }

    @Test
    fun roomCodeSession_tracksTwoPeerCapAndReconnectingState() {
        val reconnecting = RoomCodeSession(
            roomCode = "K7M9P2",
            role = RoomRole.HOST,
            status = RoomSessionStatus.RECONNECTING,
            peerCount = 2,
            maxPeers = RoomCodeRepository.MAX_PEERS,
            reconnectAttempt = 2,
            queuedFrameCount = 5,
        )
        assertEquals(2, reconnecting.maxPeers)
        assertTrue(reconnecting.isActive)
        assertTrue(reconnecting.isReconnecting)
        assertFalse(reconnecting.isConnected)
    }

    @Test
    fun joinUri_roundTripsCodeAndValidatedCustomRelay() {
        val defaultUri = RoomCodeRepository.buildJoinUri("k7m-9p2", RoomCodeRepository.DEFAULT_RELAY_URL)
        assertEquals("ateliertouch://join?code=K7M9P2", defaultUri)
        val (defaultCode, defaultRelay) = RoomCodeRepository.parseJoinPayload(defaultUri)
        assertEquals("K7M9P2", defaultCode)
        assertNull(defaultRelay)

        val customRelay = "wss://relay.example.com/ws"
        val customUri = RoomCodeRepository.buildJoinUri("K7M9P2", customRelay)
        assertTrue(customUri.startsWith("ateliertouch://join?code=K7M9P2&relay="))
        val (parsedCode, parsedRelay) = RoomCodeRepository.parseJoinPayload(customUri)
        assertEquals("K7M9P2", parsedCode)
        assertEquals(customRelay, parsedRelay)

        // Insecure ws:// relay parameter must be ignored while still extracting the valid code
        val (safeCode, rejectedRelay) = RoomCodeRepository.parseJoinPayload(
            "ateliertouch://join?code=K7M9P2&relay=ws%3A%2F%2Finsecure.example.com%2Fws",
        )
        assertEquals("K7M9P2", safeCode)
        assertNull(rejectedRelay)
    }

    @Test
    fun qrGenerator_encodesJoinUriWithValidIsoGeometry() {
        val uri = RoomCodeRepository.buildJoinUri("K7M9P2")
        val matrix = RoomCodeQrGenerator.encode(uri)
        assertNotNull("Join URI must encode into QR Version 2", matrix)
        val qr = matrix!!
        assertEquals(2, qr.version)
        assertEquals(25, qr.size)

        // Verify all three 7x7 finder pattern centers (3x3 solid dark core) and dark outer ring
        val finderOrigins = listOf(0 to 0, qr.size - 7 to 0, 0 to qr.size - 7)
        for ((ox, oy) in finderOrigins) {
            assertTrue(qr.get(ox, oy))
            assertTrue(qr.get(ox + 6, oy + 6))
            assertFalse(qr.get(ox + 1, oy + 1))
            assertTrue(qr.get(ox + 3, oy + 3))
        }

        // Verify alternating timing patterns on row 6 and col 6
        for (i in 8 until qr.size - 8) {
            val expectedDark = (i % 2) == 0
            assertEquals(expectedDark, qr.get(i, 6))
            assertEquals(expectedDark, qr.get(6, i))
        }

        // Verify ISO/IEC 18004 fixed dark module at (8, 4*version + 9)
        assertTrue(qr.get(8, 4 * qr.version + 9))

        // Deterministic output and boundary checks
        assertEquals(qr, RoomCodeQrGenerator.encode(uri))
        assertNull(RoomCodeQrGenerator.encode(""))
        assertNull(RoomCodeQrGenerator.encode("x".repeat(120)))
    }
}

