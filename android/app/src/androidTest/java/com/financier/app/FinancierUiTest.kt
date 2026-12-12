package com.financier.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Rule
import org.junit.Test

class FinancierUiTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun signUpAndEmailVerificationAreReachableWithoutServer() {
        // Normalize the persisted UI language before checking the auth navigation.
        val english = compose.onAllNodes(androidx.compose.ui.test.hasText("Welcome back")).fetchSemanticsNodes().isNotEmpty()
        if (english) compose.onNodeWithText("VI").performClick()
        compose.onNodeWithText("Chào mừng trở lại").assertIsDisplayed()
        compose.onNodeWithText("Chưa có tài khoản? Đăng ký").performScrollTo().performClick()
        compose.onAllNodes(androidx.compose.ui.test.hasText("Tạo tài khoản")).fetchSemanticsNodes().let { require(it.isNotEmpty()) }
        compose.onNodeWithText("Quay lại đăng nhập").performScrollTo().performClick()
        compose.onNodeWithText("Đã đăng ký nhưng chưa xác minh email").performScrollTo().performClick()
        compose.onNodeWithText("OTP 6 chữ số từ email").performScrollTo().assertIsDisplayed()
    }
}
